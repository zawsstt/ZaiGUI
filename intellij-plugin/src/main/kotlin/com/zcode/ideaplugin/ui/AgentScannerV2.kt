package com.zcode.ideaplugin.ui

import com.zcode.ideaplugin.protocol.Credentials
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/**
 * 子智能体磁盘扫描器 V2（官方开源语义对齐版，官方源码：
 * core/src/subagent/profile.ts + profile-frontmatter.ts + bootstrap/src/subagents.ts）
 *
 * 与 [AgentScanner]（V1，保留兼容）的差异——按《官方能力融合评估》第四节 7 点全做：
 * 1. 加载根：user = `<storageRoot>/agents`（dataBaseDir 感知）；project = `<project>/.zcode/agents`
 *    （含 git 根上溯，沿 V1 实测口径）；目录递归扫描 `.md`/`.markdown`（官方 listMarkdownFiles）。
 * 2. 归并：内置 general-purpose/Explore 先入表（builtin 条目），user/project 同名后到覆盖——
 *    扫描结果按 scope 分组不去重跨 scope，同名覆盖以 warning 提示。
 * 3. 保留名：general-purpose/Explore 创建/改名时拒绝（写入校验），扫描时标记 reservedName。
 * 4. 项目级安全剥权：project scope 的 permissionMode 不生效（官方 sanitizeProjectAgentProfile
 *    同语义）——扫描时标记 strippedBySanitize + warning，写入时直接剥除。
 * 5. frontmatter 全字段：model（picker 串）+thoughtLevel（=官方 modelSelection 的 Markdown
 *    正式形态）、mcpServers、skills、maxTurns、background、color、injectAgentsMd、
 *    memory(user|project|local)、permissionMode(auto|plan)、tools/disallowedTools
 *    （工具名可带 "(…)" 参数后缀，入库前剥成裸名；null=未配置/继承，[]=显式空）。
 * 6. 无热加载：改动需重启会话/app-server 生效（scanResponse 带 restartRequired 提示位）。
 * 7. 禁用态：`<storageRoot>/v2/agents-state.json` 的 disabledAgentIds，状态 id 对齐官方
 *    createAgentStateId = `user:user:<name小写>`（仅 user scope 可禁用）；本类读+写双向，
 *    与官方 GUI 互兼容。
 *
 * op 契约（webview 侧对接，响应 op = 请求 op 回显）：
 *   agentsScanV2     → { op, agents:[{name,description,path,scope,builtin,reservedName,
 *                      enabled,strippedBySanitize,fields:{…},warnings:[String]}],
 *                      errors:[{path,message}], restartRequired:true }
 *   agentsWriteV2    { scope, agent:{…}, originalName? }
 *                    → { op, ok, [code,message] | [name,scope,path,sanitized,warnings] }
 *   agentsSetEnabledV2 { name, scope, enabled }
 *                    → { op, ok, [code,message] | [name,scope,enabled,restartRequired] }
 */
object AgentScannerV2 {

    /** 官方保留名（RESERVED_AGENT_NAMES）：不可被用户/项目定义占用（可同名覆盖内置，但创建入口拒绝） */
    val RESERVED_NAMES = setOf("general-purpose", "Explore")

    /** 官方 VALID_COLORS（profile.ts） */
    val COLORS = listOf("red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan")

    /** 官方 VALID_MEMORY_SCOPES */
    val MEMORY_SCOPES = setOf("user", "project", "local")

    /** 官方 VALID_PERMISSION_MODES */
    val PERMISSION_MODES = setOf("auto", "plan")

    /** name 校验（沿 V1 实测正则） */
    val NAME_RE = Regex("^[a-z0-9][a-z0-9._-]{0,127}$")

    /** model 的“跟随主 Agent”别名（官方 INHERIT_NAMES，视同未配置） */
    private val INHERIT_MODEL_NAMES = setOf("inherit", "main", "sonnet", "opus", "haiku")

    private val LOCK = Any()
    private val prettyJson = Json { prettyPrint = true; prettyPrintIndent = "  " }

    /** 扫描结果：内置条目在前，user/project 文件条目在后（官方 normalizeAgentProfiles 顺序） */
    data class ScanResult(
        val agents: List<AgentDefV2>,
        /** 整文件被忽略的诊断（缺 name/description、mcpServers 形态非法等） */
        val errors: List<ParseError>,
    )

    data class ParseError(val path: String, val message: String)

    data class AgentDefV2(
        val name: String,
        val description: String,
        /** .md 绝对路径；内置条目为空串 */
        val path: String,
        /** builtin | user | project（内置条目额外带 builtin=true） */
        val scope: String,
        val builtin: Boolean,
        val reservedName: Boolean,
        val enabled: Boolean,
        /** project scope 的 permissionMode 被安全剥除（官方 sanitize 同语义） */
        val strippedBySanitize: Boolean,
        val warnings: List<String>,
        // ---- frontmatter 全字段（null = 未配置；列表 [] = 显式空） ----
        val systemPrompt: String,
        /** 官方 modelSelection 的 Markdown 正式形态：model picker 串（"providerId/modelId" 或 custom 编码） */
        val model: String?,
        val thoughtLevel: String?,
        val color: String?,
        val tools: List<String>?,
        val disallowedTools: List<String>?,
        val skills: List<String>?,
        val mcpServers: List<String>?,
        val maxTurns: Int?,
        val background: Boolean?,
        val injectAgentsMd: Boolean?,
        val memory: String?,
        val permissionMode: String?,
    )

    // ============ 扫描 ============

    /** 全量扫描（内置 + user + project），disabled 的 user 条目保留并标 enabled=false */
    fun scan(projectBasePath: String?): ScanResult {
        val disabled = disabledAgentIds()
        val errors = ArrayList<ParseError>()

        // 内置两条（官方 createBuiltInGeneralPurposeAgentProfile / createBuiltInExploreAgentProfile）
        val out = ArrayList<AgentDefV2>()
        out.add(
            AgentDefV2(
                name = "general-purpose",
                description = "General-purpose agent for researching complex questions, searching for code, " +
                    "and executing multi-step tasks. Use this agent when a search may span multiple files " +
                    "or when you are unsure which agent fits the task.",
                path = "",
                scope = "builtin",
                builtin = true,
                reservedName = true,
                enabled = true,
                strippedBySanitize = false,
                warnings = emptyList(),
                systemPrompt = "",
                model = null,
                thoughtLevel = null,
                color = "blue",
                tools = listOf("*"),
                disallowedTools = null,
                skills = null,
                mcpServers = null,
                maxTurns = null,
                background = null,
                injectAgentsMd = true,
                memory = null,
                permissionMode = null,
            )
        )
        out.add(
            AgentDefV2(
                name = "Explore",
                description = "Read-only search agent for broad fan-out searches - when sweeping many files, " +
                    "directories, naming conventions is needed and only the conclusion matters. " +
                    "It reads excerpts rather than whole files, so it locates code without reviewing or auditing it.",
                path = "",
                scope = "builtin",
                builtin = true,
                reservedName = true,
                enabled = true,
                strippedBySanitize = false,
                warnings = emptyList(),
                systemPrompt = "",
                model = null,
                thoughtLevel = null,
                color = "cyan",
                tools = listOf("Bash", "Glob", "Grep", "Read", "WebFetch", "WebSearch", "TodoWrite"),
                disallowedTools = null,
                skills = null,
                mcpServers = null,
                maxTurns = null,
                background = null,
                injectAgentsMd = false,
                memory = null,
                permissionMode = null,
            )
        )

        // user 根（storageRoot dataBaseDir 感知）→ project 根（项目根 + git 根，沿 V1 口径）
        scanRoot(File(Credentials.storageRoot().toFile(), "agents"), "user", disabled, out, errors)
        if (!projectBasePath.isNullOrBlank()) {
            val roots = LinkedHashSet<File>()
            roots.add(File(projectBasePath))
            findGitRoot(projectBasePath)?.let { roots.add(it) }
            roots.forEach { base -> scanRoot(File(base, ".zcode/agents"), "project", disabled, out, errors) }
        }

        // 同作用域同名：后扫描的覆盖先扫描的（官方 active.set 后到覆盖语义），覆盖者带提示
        val byScopeName = LinkedHashMap<String, AgentDefV2>()
        for (agent in out) {
            val key = "${agent.scope}/${agent.name.lowercase()}"
            val prev = byScopeName[key]
            byScopeName[key] = if (prev != null) {
                agent.copy(warnings = agent.warnings + "同作用域同名定义覆盖：${prev.path} 被 ${agent.path} 覆盖")
            } else {
                agent
            }
        }

        // 跨作用域同名覆盖提示（user 覆盖内置、project 覆盖 user/内置）
        val names = HashMap<String, Int>()
        val merged = ArrayList<AgentDefV2>(byScopeName.size)
        for (agent in byScopeName.values) {
            val lower = agent.name.lowercase()
            val seen = names[lower]
            val extra = if (seen == null) {
                null
            } else if (agent.reservedName && !agent.builtin) {
                "保留名 ${agent.name}：本定义将覆盖内置 ${agent.name}"
            } else {
                "同名 ${agent.name}：本定义（scope=${agent.scope}）将覆盖先载入的同名 profile"
            }
            names[lower] = (seen ?: 0) + 1
            merged.add(if (extra != null) agent.copy(warnings = agent.warnings + extra) else agent)
        }
        return ScanResult(merged, errors)
    }

    /** 递归扫一个根目录（官方 listMarkdownFiles：.md/.markdown，按路径字典序） */
    private fun scanRoot(
        dir: File,
        scope: String,
        disabled: Set<String>,
        out: MutableList<AgentDefV2>,
        errors: MutableList<ParseError>,
    ) {
        val files = ArrayList<File>()
        listMarkdownFiles(dir, files)
        files.sortedBy { it.absolutePath.lowercase() }.forEach { f ->
            when (val parsed = parseAgentFile(f, scope)) {
                is FileParseOutcome.Error -> errors.add(ParseError(f.absolutePath, parsed.message))
                is FileParseOutcome.Ok -> {
                    val agent = parsed.def
                    val isEnabled = scope != "user" || agentStateId(agent.name) !in disabled
                    out.add(
                        if (isEnabled) agent
                        else agent.copy(enabled = false)
                    )
                }
            }
        }
    }

    private fun listMarkdownFiles(dir: File, out: MutableList<File>) {
        val entries = dir.listFiles() ?: return
        for (f in entries) {
            if (f.isDirectory) {
                listMarkdownFiles(f, out)
            } else if (f.isFile && (f.name.endsWith(".md") || f.name.endsWith(".markdown"))) {
                out.add(f)
            }
        }
    }

    // ============ 单文件解析 ============

    private sealed interface FileParseOutcome {
        data class Ok(val def: AgentDefV2) : FileParseOutcome
        data class Error(val message: String) : FileParseOutcome
    }

    private fun parseAgentFile(f: File, scope: String): FileParseOutcome {
        val text = try {
            f.readText(Charsets.UTF_8)
        } catch (_: Exception) {
            return FileParseOutcome.Error("读取失败（无权限或编码异常）")
        }
        val (frontmatter, body) = splitFrontmatter(text)
        if (frontmatter == null) {
            return FileParseOutcome.Error("缺少 frontmatter（name/description 必须写在 --- 块内）")
        }
        val fm = try {
            parseFrontmatter(frontmatter)
        } catch (_: Exception) {
            return FileParseOutcome.Error("frontmatter 解析失败")
        }
        val name = fm.scalar("name")?.trim()?.takeIf { it.isNotEmpty() }
            ?: return FileParseOutcome.Error("frontmatter 缺少必填字段 name")
        val description = fm.scalar("description")?.replace("\\n", "\n")?.trim()?.takeIf { it.isNotEmpty() }
            ?: return FileParseOutcome.Error("frontmatter 缺少必填字段 description")

        val warnings = ArrayList<String>()

        // mcpServers：必须是纯 server 名列表（官方 agent_invalid_mcp_servers 语义：形态非法整文件忽略）
        if (fm.bareListKeys.contains("mcpServers") || fm.invalidNestedKeys.contains("mcpServers")) {
            return FileParseOutcome.Error("mcpServers 必须是父级 server 名列表（不支持嵌套 mapping / 空块）")
        }
        val mcpRaw = fm["mcpServers"]
        val mcpServers = when {
            mcpRaw == null -> null
            mcpRaw is FmValue.List && mcpRaw.items.all { it.trim().isNotEmpty() } -> mcpRaw.items.map { it.trim() }
            else -> return FileParseOutcome.Error("mcpServers 必须是父级 server 名列表")
        }

        val color = fm.scalar("color")?.trim()?.takeIf { it.isNotEmpty() }
        val colorValid = color == null || color in COLORS
        if (!colorValid) warnings.add("color \"$color\" 不在合法枚举内，已忽略（${COLORS.joinToString("/")}）")

        val pmRaw = fm.scalar("permissionMode")?.trim()?.takeIf { it.isNotEmpty() }
        val pmValid = pmRaw == null || pmRaw in PERMISSION_MODES
        if (!pmValid) warnings.add("permissionMode \"$pmRaw\" 不合法（仅 auto/plan），已忽略")
        // 项目级剥权（官方 sanitizeProjectAgentProfile：project scope 的 permissionMode 一律不生效）
        val strippedBySanitize = scope == "project" && pmRaw != null && pmValid
        val permissionMode = if (scope == "project") {
            if (strippedBySanitize) {
                warnings.add("project scope 的 permissionMode 已被安全剥除（官方 sanitizeProjectAgentProfile 同语义），不参与运行")
            }
            null
        } else if (pmValid) pmRaw else null

        val memoryRaw = fm.scalar("memory")?.trim()?.takeIf { it.isNotEmpty() }
        val memoryValid = memoryRaw == null || memoryRaw in MEMORY_SCOPES
        if (!memoryValid) warnings.add("memory \"$memoryRaw\" 不合法（须 user/project/local），已忽略")

        val maxTurns = fm.scalar("maxTurns")?.trim()?.takeIf { it.isNotEmpty() }?.toIntOrNull()
        if (maxTurns != null && maxTurns <= 0) warnings.add("maxTurns 须为正整数，已忽略")

        return FileParseOutcome.Ok(
            AgentDefV2(
                name = name,
                description = description,
                path = f.absolutePath,
                scope = scope,
                builtin = false,
                reservedName = name in RESERVED_NAMES,
                enabled = true,
                strippedBySanitize = strippedBySanitize,
                warnings = warnings,
                systemPrompt = body.trim(),
                model = fm.scalar("model")?.trim()
                    ?.takeIf { it.isNotEmpty() && it.lowercase() !in INHERIT_MODEL_NAMES },
                thoughtLevel = fm.scalar("thoughtLevel")?.trim()?.takeIf { it.isNotEmpty() },
                color = if (colorValid) color else null,
                tools = fm.stringList("tools")?.map(::toolBareName),
                disallowedTools = fm.stringList("disallowedTools")?.map(::toolBareName),
                skills = fm.stringList("skills"),
                mcpServers = mcpServers,
                maxTurns = maxTurns?.takeIf { it > 0 },
                background = fm.boolOrNull("background"),
                injectAgentsMd = fm.boolOrNull("injectAgentsMd"),
                memory = if (memoryValid) memoryRaw else null,
                permissionMode = permissionMode,
            )
        )
    }

    /** 官方 toolNameFromSpec："Bash(…)" → "Bash" */
    private fun toolBareName(spec: String): String {
        val trimmed = spec.trim()
        val idx = trimmed.indexOf('(')
        return if (idx < 0) trimmed else trimmed.substring(0, idx).trim()
    }

    // ============ frontmatter 解析（大小写敏感 camelCase，对齐官方 parseLooseFrontmatter） ============

    /** 解析值：标量（保留原文）或列表；bareListKeys = 块列表 key 无条目（官方 bareValueKeys）；
     *  invalidNestedKeys = 块列表 key 下出现嵌套 mapping（官方同概念） */
    private class FmParse(
        val values: MutableMap<String, FmValue>,
        val bareListKeys: MutableSet<String>,
        val invalidNestedKeys: MutableSet<String>,
    ) {
        fun scalar(key: String): String? = (values[key] as? FmValue.Scalar)?.raw
        fun stringList(key: String): List<String>? = when (val v = values[key]) {
            null -> null
            is FmValue.Scalar -> splitListString(v.raw)?.takeIf { it.isNotEmpty() }
            is FmValue.List -> v.items.map { it.trim() }.filter { it.isNotEmpty() }
        }
        fun boolOrNull(key: String): Boolean? = when (val v = values[key]) {
            null -> null
            is FmValue.Scalar -> when (v.raw.trim().lowercase()) {
                "true" -> true
                "false" -> false
                else -> null
            }
            is FmValue.List -> null
        }
        operator fun get(key: String): FmValue? = values[key]
    }

    private sealed interface FmValue {
        data class Scalar(val raw: String) : FmValue
        data class List(val items: kotlin.collections.List<String>) : FmValue
    }

    /**
     * 拆 frontmatter：`---` 开行到下一个 `---` 行（官方 splitMarkdownFrontmatter）。
     * 无 frontmatter 返回 null（body 原文）。
     */
    private fun splitFrontmatter(content: String): Pair<String?, String> {
        val normalized = content.removePrefix("\uFEFF")
        val lines = normalized.split(Regex("\r?\n"))
        if (lines.isEmpty() || lines[0].trim() != "---") return null to normalized
        var endIndex = -1
        for (i in 1 until lines.size) {
            if (lines[i].trim() == "---") {
                endIndex = i
                break
            }
        }
        if (endIndex < 0) return null to normalized
        val fm = lines.subList(1, endIndex).joinToString("\n")
        val body = lines.subList(endIndex + 1, lines.size).joinToString("\n")
        return fm to body
    }

    /** 行级解析：`key: value` 标量 / `key:` + 缩进 `- item` 块列表 / `[a, b]` 行内列表 */
    private fun parseFrontmatter(fm: String): FmParse {
        val values = LinkedHashMap<String, FmValue>()
        val bareListKeys = LinkedHashSet<String>()
        val invalidNestedKeys = LinkedHashSet<String>()
        var pendingListKey: String? = null
        var pendingItems = ArrayList<String>()

        fun flushPending() {
            val key = pendingListKey ?: return
            if (pendingItems.isEmpty()) {
                // 块列表无条目：按未配置处理（官方 bareValueKeys 对 tools/skills 的语义）
                bareListKeys.add(key)
            } else {
                values[key] = FmValue.List(pendingItems)
            }
            pendingListKey = null
            pendingItems = ArrayList()
        }

        for (rawLine in fm.split(Regex("\r?\n"))) {
            val line = rawLine.trimEnd()
            if (line.isBlank() || line.trimStart().startsWith("#")) continue

            val listMatch = Regex("^\\s*-\\s+(.*)$").find(line)
            val key = pendingListKey
            if (listMatch != null && key != null) {
                pendingItems.add(unquote(listMatch.groupValues[1].trim()))
                continue
            }
            // 块列表 key 下的缩进 mapping 行 = 嵌套结构（官方判定：mcpServers 场景必须拒绝）
            if (key != null && rawLine.firstOrNull()?.isWhitespace() == true &&
                Regex("^\\s+[A-Za-z][A-Za-z0-9_-]*\\s*:").containsMatchIn(rawLine)
            ) {
                invalidNestedKeys.add(key)
                flushPending()
                continue
            }
            flushPending()
            val kv = Regex("^([A-Za-z][A-Za-z0-9_-]*)\\s*:\\s*(.*)$").find(line) ?: continue
            val k = kv.groupValues[1]
            var value = kv.groupValues[2].trim()
            if (value.isEmpty()) {
                pendingListKey = k // 块列表 key（也可能是空值，收尾按 bare 处理）
                continue
            }
            value = stripInlineComment(value)
            if (value.startsWith("[") && value.endsWith("]")) {
                values[k] = FmValue.List(
                    splitTopLevel(value.substring(1, value.length - 1))
                        .map { unquote(it.trim()) }
                        .filter { it.isNotEmpty() }
                )
            } else {
                values[k] = FmValue.Scalar(unquote(value))
            }
        }
        flushPending()
        return FmParse(values, bareListKeys, invalidNestedKeys)
    }

    /** 顶层逗号切分（引号内逗号不切，官方 splitTopLevelList 简化版） */
    private fun splitTopLevel(value: String): List<String> {
        val out = ArrayList<String>()
        val current = StringBuilder()
        var quote: Char? = null
        for (c in value) {
            if (quote == null && (c == '"' || c == '\'')) {
                quote = c
            } else if (quote == c) {
                quote = null
            }
            if (quote == null && c == ',') {
                out.add(current.toString())
                current.setLength(0)
                continue
            }
            current.append(c)
        }
        out.add(current.toString())
        return out
    }

    /** 官方 stripInlineComment：引号外的 " #" 起为注释 */
    private fun stripInlineComment(value: String): String {
        var quote: Char? = null
        var i = 0
        while (i < value.length) {
            val c = value[i]
            if ((c == '"' || c == '\'') && (i == 0 || value[i - 1] != '\\')) {
                quote = if (quote == c) null else (quote ?: c)
            }
            if (quote == null && c == '#' && i > 0 && value[i - 1].isWhitespace()) {
                return value.substring(0, i).trimEnd()
            }
            i++
        }
        return value
    }

    private fun unquote(v: String): String = when {
        v.length >= 2 && v.first() == '"' && v.last() == '"' ->
            v.substring(1, v.length - 1).replace("\\\"", "\"").replace("\\\\", "\\")
        v.length >= 2 && v.first() == '\'' && v.last() == '\'' -> v.substring(1, v.length - 1)
        else -> v
    }

    /** 官方 normalizeStringList：逗号/空白分隔字符串也接受 */
    private fun splitListString(raw: String): List<String>? =
        raw.split(Regex("[,\\s]+")).map { it.trim() }.filter { it.isNotEmpty() }.takeIf { it.isNotEmpty() }

    // ============ 渲染写入 ============

    /** frontmatter + 正文渲染（camelCase 键，null 字段省略；工具名写裸名） */
    private fun renderMarkdown(def: AgentDefV2): String {
        val sb = StringBuilder("---\n")
        sb.append("name: \"").append(escapeYaml(def.name)).append("\"\n")
        sb.append("description: \"").append(escapeYaml(def.description.replace("\n", "\\n"))).append("\"\n")
        def.model?.let { sb.append("model: \"").append(escapeYaml(it)).append("\"\n") }
        def.thoughtLevel?.let { sb.append("thoughtLevel: \"").append(escapeYaml(it)).append("\"\n") }
        def.color?.let { sb.append("color: \"").append(it).append("\"\n") }
        def.memory?.let { sb.append("memory: \"").append(it).append("\"\n") }
        // project scope：permissionMode 已在写入口剥除，此处不会收到
        def.permissionMode?.let { sb.append("permissionMode: \"").append(it).append("\"\n") }
        def.tools?.let { list ->
            if (list.isNotEmpty()) {
                sb.append("tools:\n")
                list.forEach { sb.append("  - \"").append(it).append("\"\n") }
            }
        }
        def.disallowedTools?.let { list ->
            if (list.isNotEmpty()) {
                sb.append("disallowedTools:\n")
                list.forEach { sb.append("  - \"").append(it).append("\"\n") }
            }
        }
        def.skills?.let { list ->
            if (list.isNotEmpty()) {
                sb.append("skills:\n")
                list.forEach { sb.append("  - \"").append(it).append("\"\n") }
            }
        }
        def.mcpServers?.let { list ->
            if (list.isNotEmpty()) {
                sb.append("mcpServers:\n")
                list.forEach { sb.append("  - \"").append(it).append("\"\n") }
            }
        }
        def.maxTurns?.let { sb.append("maxTurns: ").append(it).append("\n") }
        def.background?.let { sb.append("background: ").append(it).append("\n") }
        def.injectAgentsMd?.let { sb.append("injectAgentsMd: ").append(it).append("\n") }
        sb.append("---\n\n")
        sb.append(def.systemPrompt.trimEnd()).append("\n")
        return sb.toString()
    }

    private fun escapeYaml(s: String) = s.replace("\\", "\\\\").replace("\"", "\\\"")

    private fun atomicWrite(target: File, content: String) {
        val tmp = File(target.parentFile, target.name + ".tmp")
        tmp.writeText(content, Charsets.UTF_8)
        Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
    }

    /** 作用域目录（project 依赖项目路径，由调用方保证 basePath 非空） */
    private fun scopeDir(scope: String, projectBasePath: String?): File? = when (scope) {
        "user" -> File(Credentials.storageRoot().toFile(), "agents")
        "project" -> projectBasePath?.let { File(it, ".zcode/agents") }
        else -> null
    }

    private fun findGitRoot(start: String): File? {
        var dir: File? = File(start).absoluteFile
        while (dir != null) {
            if (File(dir, ".git").exists()) return dir
            dir = dir.parentFile
        }
        return null
    }

    // ============ agents-state.json（官方 createAgentStateId：`user:user:<name小写>`） ============

    private fun stateFile(): File = File(Credentials.storageRoot().toFile(), "v2/agents-state.json")

    private fun agentStateId(name: String): String = "user:user:${name.trim().lowercase()}"

    /** disabledAgentIds（文件缺失/损坏按空处理，官方 readAgentState 同兜底） */
    private fun disabledAgentIds(): Set<String> = try {
        val f = stateFile()
        if (!f.isFile) emptySet()
        else Json.parseToJsonElement(f.readText(Charsets.UTF_8)).jsonObject["disabledAgentIds"]
            ?.let { el ->
                (el as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.content }?.toSet()
            } ?: emptySet()
    } catch (_: Exception) {
        emptySet()
    }

    /** 增删一个状态 id，其余键（builtIn/pluginModelSelectionOverrides 等）原样保留，原子写 */
    private fun writeDisabledAgentId(id: String, disabled: Boolean): Boolean = try {
        val f = stateFile()
        val root = if (f.isFile) {
            Json.parseToJsonElement(f.readText(Charsets.UTF_8)).jsonObject
        } else {
            JsonObject(emptyMap())
        }
        val oldIds = (root["disabledAgentIds"] as? JsonArray)
            ?.mapNotNull { (it as? JsonPrimitive)?.content }
            ?.toCollection(LinkedHashSet())
            ?: LinkedHashSet()
        if (disabled) oldIds.add(id) else oldIds.remove(id)
        val newRoot = buildJsonObject {
            root.forEach { (k, v) -> if (k != "disabledAgentIds") put(k, v) }
            if (oldIds.isNotEmpty()) {
                put("disabledAgentIds", JsonArray(oldIds.map { JsonPrimitive(it) }))
            }
        }
        f.parentFile?.mkdirs()
        atomicWrite(f, prettyJson.encodeToString(JsonObject.serializer(), newRoot))
        true
    } catch (_: Exception) {
        false
    }

    // ============ op 应答（响应 op = 请求 op 回显） ============

    /** op=agentsScanV2 → 清单 + 文件级诊断 + 重启提示位 */
    fun scanResponse(projectBasePath: String?): JsonObject {
        val result = scan(projectBasePath)
        return buildJsonObject {
            put("op", "agentsScanV2")
            put("agents", JsonArray(result.agents.map { agentJson(it) }))
            put("errors", JsonArray(result.errors.map {
                buildJsonObject {
                    put("path", it.path)
                    put("message", it.message)
                }
            }))
            put("restartRequired", true)
        }
    }

    private fun agentJson(a: AgentDefV2): JsonObject = buildJsonObject {
        put("name", a.name)
        put("description", a.description)
        put("path", a.path)
        put("scope", a.scope)
        put("builtin", a.builtin)
        put("reservedName", a.reservedName)
        put("enabled", a.enabled)
        put("strippedBySanitize", a.strippedBySanitize)
        put("warnings", JsonArray(a.warnings.map { JsonPrimitive(it) }))
        put("fields", buildJsonObject {
            put("systemPrompt", a.systemPrompt)
            a.model?.let { put("model", it) }
            a.thoughtLevel?.let { put("thoughtLevel", it) }
            a.color?.let { put("color", it) }
            a.tools?.let { put("tools", JsonArray(it.map { v -> JsonPrimitive(v) })) }
            a.disallowedTools?.let { put("disallowedTools", JsonArray(it.map { v -> JsonPrimitive(v) })) }
            a.skills?.let { put("skills", JsonArray(it.map { v -> JsonPrimitive(v) })) }
            a.mcpServers?.let { put("mcpServers", JsonArray(it.map { v -> JsonPrimitive(v) })) }
            a.maxTurns?.let { put("maxTurns", it) }
            a.background?.let { put("background", it) }
            a.injectAgentsMd?.let { put("injectAgentsMd", it) }
            a.memory?.let { put("memory", it) }
            a.permissionMode?.let { put("permissionMode", it) }
        })
    }

    /** op=agentsWriteV2 失败应答（ok=false + 机器可读 code） */
    private fun writeError(code: String, message: String): JsonObject = buildJsonObject {
        put("op", "agentsWriteV2")
        put("ok", false)
        put("code", code)
        put("message", message)
    }

    /**
     * op=agentsWriteV2 — 创建/更新/改名（写 <作用域>/agents/<name>.md）。
     * 入参 `{ scope, agent:{ name, description, systemPrompt?, model?, thoughtLevel?, color?,
     * tools?, disallowedTools?, skills?, mcpServers?, maxTurns?, background?, injectAgentsMd?,
     * memory?, permissionMode? }, originalName? }`。
     * 校验：保留名拒绝（reserved_name）、name 正则（invalid_name）、description 非空
     * （invalid_field）、枚举字段合法（invalid_field）、同作用域重名拒绝（duplicate_name）。
     * project scope 的 permissionMode 剥除不落盘（应答 sanitized 列出）。
     */
    fun writeResponse(msg: JsonObject, projectBasePath: String?): JsonObject {
        val scope = msg["scope"]?.let { (it as? JsonPrimitive)?.contentOrNull } ?: "user"
        if (scope !in setOf("user", "project")) {
            return writeError("invalid_scope", "无效作用域: $scope（仅 user/project）")
        }
        val obj = msg["agent"] as? JsonObject
            ?: return writeError("invalid_field", "缺少 agent 对象")
        val name = obj["name"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.trim()
            ?: return writeError("invalid_name", "缺少 name")
        if (!NAME_RE.matches(name)) {
            return writeError("invalid_name", "名称无效: $name（仅小写字母/数字/._-，开头须字母或数字）")
        }
        if (name in RESERVED_NAMES) {
            return writeError("reserved_name", "保留名不可占用: $name（general-purpose/Explore 为内置子智能体）")
        }
        val description = obj["description"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: return writeError("invalid_field", "description 必填且不能为空")

        val originalName = msg["originalName"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.takeIf { it.isNotEmpty() }
        if (originalName != null && !NAME_RE.matches(originalName)) {
            return writeError("invalid_name", "原名称无效: $originalName")
        }

        // 同作用域重名（除自身改名场景）拒绝
        val clash = scan(projectBasePath).agents.any {
            !it.builtin && it.scope == scope && it.name.lowercase() == name.lowercase() && it.name != originalName
        }
        if (clash) return writeError("duplicate_name", "同名子智能体已存在: $name")

        fun strList(key: String): List<String>? = obj[key]?.let { el ->
            (el as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull } ?: null
        }

        val warnings = ArrayList<String>()
        val sanitized = ArrayList<String>()

        val color = obj["color"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.takeIf { it.isNotEmpty() }
        if (color != null && color !in COLORS) {
            return writeError("invalid_field", "color 非法: $color（${COLORS.joinToString("/")}）")
        }
        val memory = obj["memory"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.takeIf { it.isNotEmpty() }
        if (memory != null && memory !in MEMORY_SCOPES) {
            return writeError("invalid_field", "memory 非法: $memory（user/project/local）")
        }
        val permissionModeRaw = obj["permissionMode"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.takeIf { it.isNotEmpty() }
        if (permissionModeRaw != null && permissionModeRaw !in PERMISSION_MODES) {
            return writeError("invalid_field", "permissionMode 非法: $permissionModeRaw（auto/plan）")
        }
        val maxTurns = obj["maxTurns"]?.let { (it as? JsonPrimitive)?.intOrNull }
        if (obj.containsKey("maxTurns") && maxTurns == null) {
            return writeError("invalid_field", "maxTurns 须为正整数")
        }
        if (maxTurns != null && maxTurns <= 0) {
            return writeError("invalid_field", "maxTurns 须为正整数")
        }

        // project scope：permissionMode 剥除（官方 sanitizeProjectAgentProfile 同语义）
        val permissionMode = if (scope == "project" && permissionModeRaw != null) {
            sanitized.add("permissionMode")
            warnings.add("project scope 的 permissionMode 已剥除不落盘（官方 sanitizeProjectAgentProfile 同语义）")
            null
        } else {
            permissionModeRaw
        }

        val def = AgentDefV2(
            name = name,
            description = description,
            path = "",
            scope = scope,
            builtin = false,
            reservedName = false,
            enabled = true,
            strippedBySanitize = false,
            warnings = emptyList(),
            systemPrompt = obj["systemPrompt"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.trim() ?: "",
            model = obj["model"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.trim()
                ?.takeIf { it.isNotEmpty() && it.lowercase() !in INHERIT_MODEL_NAMES },
            thoughtLevel = obj["thoughtLevel"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.trim()
                ?.takeIf { it.isNotEmpty() },
            color = color,
            tools = strList("tools")?.map(::toolBareName),
            disallowedTools = strList("disallowedTools")?.map(::toolBareName),
            skills = strList("skills"),
            mcpServers = strList("mcpServers"),
            maxTurns = maxTurns,
            background = obj["background"]?.let { (it as? JsonPrimitive)?.booleanOrNull },
            injectAgentsMd = obj["injectAgentsMd"]?.let { (it as? JsonPrimitive)?.booleanOrNull },
            memory = memory,
            permissionMode = permissionMode,
        )

        val dir = scopeDir(scope, projectBasePath)
            ?: return writeError("invalid_scope", "project 作用域需要项目路径")
        if (!dir.exists() && !dir.mkdirs()) {
            return writeError("io", "创建目录失败: ${dir.absolutePath}")
        }

        val ok = synchronized(LOCK) {
            try {
                atomicWrite(File(dir, "$name.md"), renderMarkdown(def))
                // 改名清理旧文件（先写新成功再删旧，失败留旧文件不影响新定义生效）
                if (originalName != null && originalName != name) {
                    val old = File(dir, "$originalName.md")
                    if (old.exists()) old.delete()
                }
                true
            } catch (_: Exception) {
                false
            }
        }
        if (!ok) return writeError("io", "写入失败（目录不可写？）")

        return buildJsonObject {
            put("op", "agentsWriteV2")
            put("ok", true)
            put("name", name)
            put("scope", scope)
            put("path", File(dir, "$name.md").absolutePath)
            put("renamedFrom", originalName ?: "")
            put("sanitized", JsonArray(sanitized.map { JsonPrimitive(it) }))
            put("warnings", JsonArray(warnings.map { JsonPrimitive(it) }))
            put("restartRequired", true)
        }
    }

    /**
     * op=agentsSetEnabledV2 — 启用/禁用（写 agents-state.json 的 disabledAgentIds，
     * 官方 GUI 同一文件同一 id 格式，双向兼容）。官方仅 user scope 支持禁用。
     */
    fun setEnabledResponse(msg: JsonObject): JsonObject {
        val name = msg["name"]?.let { (it as? JsonPrimitive)?.contentOrNull }
            ?: return buildJsonObject {
                put("op", "agentsSetEnabledV2")
                put("ok", false)
                put("code", "invalid_name")
                put("message", "缺少 name")
            }
        if (!NAME_RE.matches(name)) {
            return buildJsonObject {
                put("op", "agentsSetEnabledV2")
                put("ok", false)
                put("code", "invalid_name")
                put("message", "名称无效: $name")
            }
        }
        val scope = msg["scope"]?.let { (it as? JsonPrimitive)?.contentOrNull } ?: "user"
        val enabled = msg["enabled"]?.let { (it as? JsonPrimitive)?.booleanOrNull }
            ?: return buildJsonObject {
                put("op", "agentsSetEnabledV2")
                put("ok", false)
                put("code", "invalid_field")
                put("message", "缺少 enabled")
            }
        if (scope != "user") {
            return buildJsonObject {
                put("op", "agentsSetEnabledV2")
                put("ok", false)
                put("code", "unsupported_scope")
                put("message", "官方仅 user 作用域支持禁用（scope=$scope）")
            }
        }
        val ok = synchronized(LOCK) { writeDisabledAgentId(agentStateId(name), !enabled) }
        return if (ok) {
            buildJsonObject {
                put("op", "agentsSetEnabledV2")
                put("ok", true)
                put("name", name)
                put("scope", scope)
                put("enabled", enabled)
                put("restartRequired", true)
            }
        } else {
            buildJsonObject {
                put("op", "agentsSetEnabledV2")
                put("ok", false)
                put("code", "io")
                put("message", "写入 agents-state.json 失败")
            }
        }
    }
}
