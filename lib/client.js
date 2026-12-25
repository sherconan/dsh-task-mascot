// dsh-task-mascot — browser half. Plain JS in the dsh ModuleLoader format (no build step).
window.__ModuleLoader__.load({
  id: 'dsh-task-mascot',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    const React = require('react');
    const h = React.createElement;
    const API = '/api/dsh-task-mascot';
    const LS_KEY = 'dsh-task-mascot:settings:v1';

    // ---------------------------------------------------------------- mapping
    /** Default tool → state rules, first match wins. `ext` (optional) matches the target file extension. */
    const DEFAULT_RULES = [
      // v2: shell commands are sub-classified by the command text (`cmd` regex, browser-side only)
      { tool: '^(bash|pwsh)$', cmd: '^\\s*(git\\s+diff|diff|cmp)\\b', state: 'diff' },
      { tool: '^(bash|pwsh)$', cmd: '^\\s*(git|gh)\\b', state: 'git' },
      { tool: '^(bash|pwsh)$', cmd: '(^|[;&|]\\s*)((npm|pnpm|yarn|bun)\\s+(run\\s+)?test|npx\\s+(jest|vitest|playwright)|pytest|jest|vitest|go\\s+test|cargo\\s+test|node\\s+--test|make\\s+test|mvn\\s+test)\\b', state: 'test' },
      { tool: '^(bash|pwsh)$', cmd: '(^|[;&|]\\s*)(sudo\\s+)?((npm|pnpm|yarn|bun)\\s+(i|install|add|ci)|pip3?\\s+install|uv\\s+(add|pip\\s+install|sync)|apt(-get)?\\s+install|brew\\s+install|cargo\\s+(add|install)|go\\s+get|gem\\s+install|Install-Module)\\b', state: 'install' },
      { tool: '^(bash|pwsh)$', cmd: '(^|[;&|]\\s*)(curl|wget|aria2c|Invoke-WebRequest|iwr|scp|rsync)\\b', state: 'download' },
      { tool: '^(bash|pwsh)$', cmd: '(^|[;&|]\\s*)(sudo\\s+)?(rm|rmdir|unlink|del|Remove-Item|shred)\\b', state: 'delete' },
      { tool: '^(write|edit|str_replace_editor|apply_patch)$', ext: '^(md|mdx|txt|rst|adoc|docx?|tex)$', state: 'writingdoc' },
      { tool: '^write$', state: 'coding' },
      { tool: '^(edit|str_replace_editor|apply_patch)$', state: 'editing' },
      { tool: '^read_image$', state: 'media' },
      { tool: '^(mcp__.*|mcp[_-].*|list_mcp_resources|read_mcp_resource|list_mcp_resource_templates)$', state: 'mcp' },
      { tool: '^(read|lsp|cordis_inspect(_.*)?|user_terminal_list|user_terminal_read)$', state: 'reading' },
      // session_send_message messages another session; must win over session_* (memory)
      { tool: '^session_send_message$', state: 'subagents' },
      { tool: '^(session_.*|list_session|list_workspace)$', state: 'memory' },
      { tool: '^(glob|grep)$', state: 'search' },
      { tool: '^(web_search|web_fetch|stagehand_.*)$', state: 'web' },
      { tool: '^(create_worktree|enter_worktree|exit_worktree|load_workspace_dependencies)$', state: 'git' },
      { tool: '^(bash|pwsh|terminal_.*|job_.*)$', state: 'cmd' },
      // document_* is the 0.2.3-alpha.3 rename of office_*; keep both so old session replays still match
      { tool: '^(run_code|workflow|office_recalculate|document_recalculate)$', state: 'runcode' },
      { tool: '^(office_convert|office_render|document_convert|document_render|document_.*)$', state: 'document' },
      { tool: '^(todo_write|exit_plan_mode|create_goal|get_goal|update_goal|schedule_.*)$', state: 'planning' },
      { tool: '^(subagent|subagent_fork|subagent_oar|list_subagent_models|send_message|session_send_message|list_agents|interrupt_agent|spawn_teammate|wait_agent|team_task_.*|ralph)$', state: 'subagents' },
      { tool: '^ask_user_question$', state: 'ask' },
      { tool: '^propose_action$', state: 'waiting' },
      { tool: '^present$', state: 'present' },
      { tool: '^skill$', state: 'skill' },
      { tool: '^im_.*$', state: 'message' },
      { tool: '^(plugin_.*|manage_plugins|switch_host|change_host|list_host|working_directory)$', state: 'plugin' },
      { tool: '^(cua|cua_run_code)$', state: 'cua' },
      { tool: '.*', state: 'tools' },
    ];
    const ALL_STATES = ['idle', 'thinking', 'reading', 'search', 'coding', 'editing', 'writingdoc', 'cmd', 'data', 'planning', 'subagents', 'tools', 'summary', 'waiting', 'done', 'error',
      // v2
      'web', 'download', 'git', 'test', 'install', 'create', 'delete', 'mcp', 'memory', 'media', 'diff',
      'retry', 'worried', 'busy', 'subtask', 'denied', 'interrupted', 'sweat', 'tired', 'cheer', 'refused', 'allclear',
      // v3
      'cua', 'ask', 'present', 'document', 'runcode', 'skill', 'message', 'plugin'];

    function compileRules(rules) {
      const out = [];
      for (const r of rules || []) {
        try { out.push({ tool: new RegExp(r.tool || '.*', 'i'), ext: r.ext ? new RegExp(r.ext, 'i') : null, cmd: r.cmd ? new RegExp(r.cmd, 'i') : null, state: String(r.state || 'tools') }); } catch (_e) { /* skip bad regex */ }
      }
      return out;
    }
    function stateForTool(tool, args, compiled) {
      const ext = args && typeof args === 'object' ? args.ext : undefined;
      const cmd = args && typeof args === 'object' && typeof args.command === 'string' ? args.command : undefined;
      for (const r of compiled) {
        if (!r.tool.test(tool || '')) continue;
        if (r.ext && !(ext && r.ext.test(ext))) continue;
        if (r.cmd && !(cmd && r.cmd.test(cmd))) continue;
        return r.state;
      }
      return 'tools';
    }
    /** Resolve a logical state to a state the pack actually has, via manifest fallbacks then a global chain. */
    const GLOBAL_FALLBACK = { writingdoc: ['document', 'editing', 'coding'], data: ['runcode', 'cmd', 'thinking'], tools: ['cmd', 'thinking'], subagents: ['planning', 'tools'], summary: ['present', 'done', 'thinking'], idle: ['waiting', 'thinking'], generating: ['thinking'],
      // v2 states degrade gracefully on packs that only ship the v1 set (e.g. claude)
      web: ['search'], download: ['web', 'cmd'], git: ['cmd'], test: ['cmd'], install: ['download', 'cmd'], create: ['coding'], delete: ['cmd'], mcp: ['tools', 'cmd'], memory: ['search', 'reading'], media: ['reading'], diff: ['editing', 'reading'],
      retry: ['error', 'thinking'], worried: ['error'], busy: ['cmd', 'thinking'], subtask: ['done'], denied: ['error'], interrupted: ['waiting', 'idle'], refused: ['worried', 'denied', 'error'], sweat: ['thinking'], tired: ['waiting', 'thinking'], cheer: ['done'], allclear: ['cheer', 'done'],
      // v3 states degrade on packs that do not ship the new clips (e.g. claude)
      cua: ['coding', 'tools', 'cmd'], ask: ['waiting', 'thinking'], present: ['done', 'thinking'], document: ['editing', 'writingdoc'], runcode: ['coding', 'data', 'cmd'], skill: ['reading', 'thinking'], message: ['web', 'search', 'thinking'], plugin: ['mcp', 'tools', 'cmd'] };
    /**
     * A/B variants: manifest.variants = { coding: ['coding','coding_b'], ... }. `mode` 'alternate' picks by
     * seed parity (step number), 'random' hashes the seed, 'off' keeps the base state. Deterministic per seed so
     * a step never flickers between variants across re-renders.
     */
    function pickVariant(state, manifest, seed, mode) {
      const list = manifest && manifest.variants && manifest.variants[state];
      if (!state || !Array.isArray(list) || list.length < 2 || mode === 'off') return state;
      const ok = list.filter((s) => manifest.states && manifest.states[s]); if (!ok.length) return state;
      let i = seed | 0;
      if (mode === 'random') { let x = (i + 0x9e3779b9) | 0; x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); i = (x ^ (x >>> 16)) >>> 0; }
      return ok[Math.abs(i) % ok.length];
    }
    function resolveState(state, manifest) {
      const has = (s) => !!(manifest && manifest.states && manifest.states[s]);
      const seen = new Set(); const queue = [state];
      while (queue.length) {
        const s = queue.shift(); if (seen.has(s)) continue; seen.add(s);
        if (has(s)) return s;
        const fb = (manifest && manifest.fallback && manifest.fallback[s]) || GLOBAL_FALLBACK[s] || [];
        queue.push(...fb);
      }
      const star = (manifest && manifest.fallback && manifest.fallback['*']) || ['thinking'];
      for (const s of star) if (has(s)) return s;
      const keys = manifest && manifest.states ? Object.keys(manifest.states) : [];
      return keys[0] || null;
    }

    // ---------------------------------------------------------------- activity state machine
    /**
     * Tracks one "focus" session. Priority: error/done one-shot > waiting (approval/question) >
     * active tool > generating/thinking > idle.
     */
    function createMachine(opts) {
      const o = Object.assign({ oneShotMs: 3000, toolLingerMs: 1200, idleAfterMs: 20000, now: () => Date.now() }, opts || {});
      let compiled = compileRules(o.rules || DEFAULT_RULES);
      const st = { running: false, waiting: false, tools: new Map(), lastTool: null, lastToolEnd: 0, oneShot: null, lastActivity: 0, sessionId: null, label: '' };
      function setRules(r) { compiled = compileRules(r && r.length ? r : DEFAULT_RULES); }
      function feed(f) {
        if (!f || !f.kind) return;
        const t = o.now();
        if (f.sessionId) st.sessionId = f.sessionId;
        st.lastActivity = t;
        switch (f.kind) {
          case 'turn-start': case 'user-message': st.running = true; st.oneShot = null; break;
          case 'step-start': case 'generating': st.running = true; break;
          case 'tool-call': {
            st.running = true;
            const s = stateForTool(f.tool, f.args, compiled);
            st.tools.set(f.callId || f.tool + ':' + t, { state: s, tool: f.tool, at: t });
            st.lastTool = { state: s, tool: f.tool }; st.label = f.tool || '';
            break;
          }
          case 'tool-result': {
            if (f.callId && st.tools.has(f.callId)) st.tools.delete(f.callId);
            else if (st.tools.size) st.tools.delete(st.tools.keys().next().value);
            st.lastToolEnd = t;
            break;
          }
          case 'approval': case 'question': st.waiting = !!f.pending; break;
          case 'turn-end': {
            st.running = false; st.waiting = false; st.tools.clear();
            const err = f.reason && !/^(completed|complete|stop|end_turn|done|ok)$/i.test(f.reason) && /error|fail/i.test(f.reason);
            const cancelled = /cancel|interrupt|abort/i.test(f.reason || '');
            if (!cancelled) st.oneShot = { state: err ? 'error' : 'done', until: t + o.oneShotMs };
            break;
          }
          default: break;
        }
      }
      /** Coarse status from useSessions() (fallback when SSE is absent). */
      function feedStatus(s) {
        if (!s) return;
        const t = o.now();
        if (s.pendingInteraction && !st.waiting) { st.waiting = true; st.lastActivity = t; }
        if (!s.pendingInteraction && st.waiting && s.source === 'status') st.waiting = false;
        if (s.running && !st.running) { st.running = true; st.lastActivity = t; }
        if (s.running === false && st.running && s.source === 'status') { feed({ kind: 'turn-end', reason: s.error ? 'error' : 'completed' }); }
      }
      function current() {
        const t = o.now();
        if (st.oneShot && t < st.oneShot.until) return { state: st.oneShot.state, oneShot: true, label: st.oneShot.state };
        if (st.oneShot && t >= st.oneShot.until) st.oneShot = null;
        if (st.waiting) return { state: 'waiting', label: 'waiting' };
        if (st.tools.size) { const last = Array.from(st.tools.values()).pop(); return { state: last.state, label: last.tool }; }
        if (st.running && st.lastTool && t - st.lastToolEnd < o.toolLingerMs) return { state: st.lastTool.state, label: st.lastTool.tool };
        if (st.running) return { state: 'thinking', label: 'thinking' };
        return { state: 'idle', label: 'idle' };
      }
      return { feed, feedStatus, current, setRules, _st: st };
    }

    // ---------------------------------------------------------------- v2: step tracker over the authenticated in-browser event stream
    const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); n = n || 48; return s.length > n ? s.slice(0, n - 1) + '…' : s; };
    const shortPath = (p) => String(p || '').split(/[\\/]/).filter(Boolean).slice(-2).join('/');
    const extOf = (p) => { const m = /\.([A-Za-z0-9]+)$/.exec(String(p || '')); return m ? m[1].toLowerCase() : undefined; };
    /** Path from write/edit-style args, or from an apply_patch patch body. */
    function toolPath(a) {
      if (!a || typeof a !== 'object') return '';
      const direct = a.file_path || a.path || a.notebook_path;
      if (direct) return String(direct);
      const raw = a.patch || a.input || a.diff || '';
      const m = /\*\*\*\s+(?:Add|Update|Delete|Rename)\s+File:\s+(\S+)/.exec(String(raw));
      return m ? m[1] : '';
    }
    /** Parse possibly-incomplete streamed JSON arguments; falls back to regex-extracting known string fields. */
    function partialArgs(raw) {
      if (raw && typeof raw === 'object') return raw;
      try { const v = JSON.parse(raw); if (v && typeof v === 'object') return v; } catch (_e) { /* partial */ }
      const o = {}; const src = String(raw || '');
      for (const k of ['file_path', 'path', 'pattern', 'command', 'description', 'query', 'url', 'prompt', 'name', 'server', 'tool', 'patch', 'input', 'uri', 'terminal', 'session_id', 'workspace_id']) {
        const m = new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"').exec(src);
        if (m) { let v; try { v = JSON.parse('"' + m[1] + '"'); } catch (_e) { v = m[1].replace(/\\(["\\/])/g, '$1').replace(/\\[nrt]/g, ' '); } o[k] = v; }
      }
      const q = /"queries"\s*:\s*\[\s*"((?:[^"\\]|\\.)*)"/.exec(src); if (q) o.queries = [q[1]];
      return o;
    }
    /**
     * Filename shown for Office tools. Official schemas (office_* and document_*) put the path in
     * `input`. toolPath treats a bare `input` string as an apply_patch body, so fall back here when
     * that string is a path rather than a patch.
     */
    function officeTarget(a, viaPath) {
      if (viaPath) return viaPath;
      const input = a && typeof a.input === 'string' ? a.input.trim() : '';
      if (!input || /[\r\n]/.test(input) || /\*\*\*\s+(?:Add|Update|Delete|Rename)\s+File:/.test(input)) return '';
      return shortPath(input);
    }
    /** Chinese one-line description of what a tool call is doing (args stay in the browser). */
    function actionText(tool, a) {
      a = a || {}; const t = String(tool || ''); const f = shortPath(toolPath(a));
      if (!t) return '准备调用工具…';
      if (/^(mcp__|mcp[_-])/i.test(t)) { const parts = t.replace(/^mcp(__|[_-])/i, '').split(/__|\//); return '调用 MCP: ' + clip(parts.join(' · '), 40); }
      switch (t) {
        case 'read': case 'read_image': return '正在读 ' + (f || '文件');
        case 'write': return '正在写 ' + (f || '文件');
        case 'edit': case 'str_replace_editor': case 'apply_patch': return '正在改 ' + (f || '文件');
        case 'grep': return '正在搜索 "' + clip(a.pattern, 30) + '"' + (a.path && a.path !== '.' ? ' @ ' + shortPath(a.path) : '');
        case 'glob': return '正在查找文件 ' + clip(a.pattern, 36);
        case 'web_search': return '正在联网搜索 "' + clip((a.queries && a.queries[0]) || a.query, 30) + '"';
        case 'web_fetch': return '正在抓取 ' + clip(a.url, 40);
        case 'bash': case 'pwsh': return a.command ? '运行 ' + clip(a.command, 44) : '准备运行命令…';
        case 'session_search': case 'session_read': case 'session_list': return '翻看历史会话' + (a.query ? ' "' + clip(a.query, 24) + '"' : '');
        case 'list_session': return '翻看会话列表' + (a.workspace_id ? ' ' + clip(a.workspace_id, 24) : '');
        case 'list_workspace': return '翻看工作区列表';
        case 'session_event_read': case 'session_event_search': case 'session_event_trace': case 'session_trace': return '翻看历史会话' + (a.query ? ' "' + clip(a.query, 24) + '"' : '');
        case 'list_mcp_resources': return '列出 MCP 资源';
        case 'list_mcp_resource_templates': return '列出 MCP 资源模板';
        case 'read_mcp_resource': return '读取 MCP 资源 ' + clip(a.uri || a.server, 30);
        case 'create_worktree': return '新建 Git worktree' + (f ? ' ' + f : '');
        case 'enter_worktree': return '进入 worktree' + (a.name || f ? ' ' + clip(a.name || f, 36) : '');
        case 'exit_worktree': return '离开 worktree';
        case 'wait_agent': return '等子代理回来';
        case 'todo_write': return '正在更新待办' + (Array.isArray(a.todos) ? '（' + a.todos.length + ' 项）' : '');
        case 'subagent': case 'subagent_fork': case 'subagent_oar': case 'spawn_teammate': return '派出子代理：' + clip(a.description || a.prompt, 36);
        case 'send_message': return '给子代理发消息';
        case 'session_send_message': return '给其他会话发消息' + (a.session_id || a.sessionId || a.target ? ' ' + clip(a.session_id || a.sessionId || a.target, 24) : '');
        case 'cordis_inspect': case 'cordis_inspect_list': case 'cordis_inspect_query': case 'cordis_inspect_tree': {
          const q = a.query; let extra = '';
          if (q && typeof q === 'object') extra = [q.platform, q.provider, q.method].filter(Boolean).join(' · ');
          else extra = q || a.name || a.id || '';
          return '正在查看插件' + (extra ? ' ' + clip(String(extra), 40) : '');
        }
        case 'ask_user_question': return '正在向你提问';
        case 'propose_action': return '正在等你确认';
        case 'user_terminal_list': return '正在查看终端列表';
        case 'user_terminal_read': return '正在读终端输出' + (a.terminal || a.name ? ' ' + clip(a.terminal || a.name, 24) : '');
        case 'office_convert': case 'document_convert': { const d = officeTarget(a, f); return '正在转换文档' + (d ? ' ' + d : ''); }
        case 'office_recalculate': case 'document_recalculate': { const d = officeTarget(a, f); return '正在重算表格' + (d ? ' ' + d : ''); }
        case 'office_render': case 'document_render': { const d = officeTarget(a, f); return '正在渲染文档' + (d ? ' ' + d : ''); }
        case 'job_output': return '查看后台任务输出' + (a.job_id || a.id ? ' ' + clip(a.job_id || a.id, 20) : '');
        case 'job_list': return '查看后台任务列表';
        case 'job_kill': return '停止后台任务' + (a.job_id || a.id ? ' ' + clip(a.job_id || a.id, 20) : '');
        case 'present': return '正在交付成果' + (f ? ' ' + f : '');
        case 'lsp': return '查询代码索引';
        case 'cua': case 'cua_run_code': return '正在操作电脑';
        case 'run_code': return '正在跑代码' + (a.description ? '：' + clip(a.description, 32) : '');
        case 'workflow': return '正在跑工作流' + (a.description || a.name ? '：' + clip(a.description || a.name, 32) : '');
        case 'skill': return '正在加载技能' + (a.name || a.skill ? ' ' + clip(a.name || a.skill, 32) : '');
        case 'plugin_manager': return '正在管理插件' + (a.action || a.op ? ' · ' + clip(a.action || a.op, 20) : '');
        case 'plugin_market': return '正在逛插件市场' + (a.query ? ' "' + clip(a.query, 24) + '"' : '');
        case 'manage_plugins': return '正在管理插件';
        case 'switch_host': case 'change_host': return '正在切换主机' + (a.host || a.name ? ' ' + clip(a.host || a.name, 24) : '');
        case 'list_host': return '正在查看可用主机';
        case 'working_directory': return '正在查看工作目录';
        case 'terminal_open': return '正在打开终端' + (a.name || a.terminal ? ' ' + clip(a.name || a.terminal, 24) : '');
        case 'terminal_close': return '正在关闭终端' + (a.name || a.terminal ? ' ' + clip(a.name || a.terminal, 24) : '');
        case 'terminal_list': return '正在查看终端列表';
        case 'terminal_read': return '正在读终端输出' + (a.terminal || a.name ? ' ' + clip(a.terminal || a.name, 24) : '');
        case 'terminal_send': return a.input || a.data || a.text ? '正在向终端发送 ' + clip(a.input || a.data || a.text, 32) : '正在向终端发送内容';
        case 'terminal_signal': return '正在向终端发送信号' + (a.signal ? ' ' + clip(a.signal, 16) : '');
        case 'schedule_create': return '正在创建日程' + (a.title || a.name ? ' ' + clip(a.title || a.name, 28) : '');
        case 'schedule_edit': return '正在修改日程' + (a.title || a.name || a.id ? ' ' + clip(a.title || a.name || a.id, 28) : '');
        case 'schedule_list': return '正在查看日程列表';
        case 'schedule_view': return '正在查看日程' + (a.id || a.title ? ' ' + clip(a.id || a.title, 24) : '');
        case 'stagehand_act': return '正在操作浏览器' + (a.action || a.instruction ? '：' + clip(a.action || a.instruction, 32) : '');
        case 'stagehand_extract': return '正在从页面提取内容';
        case 'stagehand_navigate': return '正在打开网页' + (a.url ? ' ' + clip(a.url, 40) : '');
        case 'stagehand_observe': return '正在观察页面';
        case 'stagehand_screenshot': return '正在截取页面';
        case 'stagehand_tabs': return '正在查看浏览器标签';
        case 'im_send': return '正在发消息' + (a.chat || a.channel || a.to ? ' · ' + clip(a.chat || a.channel || a.to, 24) : '');
        case 'im_reply': return '正在回复消息';
        case 'im_send_file': return '正在发送文件' + (f ? ' ' + f : '');
        case 'im_history': return '正在翻看聊天记录';
        case 'im_members': return '正在查看聊天成员';
        case 'im_read': return '正在读消息';
        case 'im_read_file': return '正在读消息里的文件';
        case 'im_read_image': return '正在读消息里的图片';
        case 'list_agents': return '正在查看子代理列表';
        case 'interrupt_agent': return '正在打断子代理';
        case 'ralph': return '正在跑 Ralph 循环' + (a.objective ? '：' + clip(a.objective, 28) : '');
        default:
          if (/^stagehand_/i.test(t)) return '正在操作浏览器';
          if (/^schedule_/i.test(t)) return '正在处理日程';
          if (/^terminal_/i.test(t)) return '正在操作终端';
          if (/^job_/i.test(t)) return '正在处理后台任务';
          if (/^im_/i.test(t)) return '正在处理消息';
          if (/^plugin_/i.test(t)) return '正在处理插件';
          if (/^document_/i.test(t)) return '正在处理文档';
          if (/^team_task_/i.test(t)) return '正在处理团队任务';
          return '调用工具 ' + t + (f ? ' · ' + f : '');
      }
    }
    // DSH reports a non-zero shell exit as a normal (isError:false) result ending in "[exit code: N]". Treat it as a failure,
// except for commands whose non-zero exit is an answer rather than an error (diff/cmp/grep/test/[).
function shellFailed(st, m) {
  if (!/^(bash|pwsh|powershell|shell)$/.test(st.tool)) return false;
  const c = m.content; const txt = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (x && x.text) || '').join('\n') : '';
  if (/\[sandbox: file access denied/i.test(txt)) return true;
  const mm = /\[exit code: (\d+)\]\s*$/.exec(txt); if (!mm || mm[1] === '0') return false;
  return !/^\s*(git\s+diff|diff|cmp|grep|rg|test|\[)\b/.test(String(st.args.command || ''));
}
function resultText(message) {
      const m = message || {}; const c = m.content;
      if (typeof c === 'string') return c;
      if (Array.isArray(c)) return c.map((x) => (x && x.text) || '').join('\n');
      if (typeof m.error === 'string') return m.error;
      return '';
    }
    /** JSON object / array dumps, including truncated `{...` / `[...]` fragments. `[sandbox:…]` stays readable. */
    function looksLikeJsonDump(s) {
      const t = String(s || '').trim();
      if (!t) return false;
      if (t[0] === '{') return true;
      return t[0] === '[' && /^\[\s*([{\["0-9]|true|false|null|\])/.test(t);
    }
    function humanJsonHint(text) {
      const t = String(text || '').trim();
      if (!looksLikeJsonDump(t)) return null;
      try {
        const v = JSON.parse(t);
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          const msg = [v.error, v.message, v.reason, v.detail].find((x) => typeof x === 'string' && x.trim());
          if (msg) return clip(String(msg).replace(/^Error:\s*/i, ''), 70);
        }
        return '';
      } catch (_e) { return ''; }
    }
    function stripMarkup(s) {
      return String(s || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<\/?[A-Za-z][\w:.-]*(?:\s[^>]*)?\/?>/g, ' ');
    }
    function isRawDumpLine(line) {
      const s = String(line || '').trim();
      if (!s) return true;
      if (looksLikeJsonDump(s) || /^"[^"]+"\s*:/.test(s) || /^[}\]],?$/.test(s)) return true;
      if (/^Updated todo list\b/i.test(s)) return true;
      if (/<\/?[A-Za-z]/.test(s)) return true;
      return false;
    }
    /** Short human line for a tool result. Raw JSON, markup, and internal receipts become '' so the card can say 完成 / 失败. */
    function resultBrief(message) {
      const raw = resultText(message);
      const structured = humanJsonHint(raw);
      if (structured !== null) return structured;
      const text = stripMarkup(raw);
      const line = text.split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).find((x) => x && !/^\[(stderr|stdout)\]$/.test(x) && !isRawDumpLine(x)) || '';
      return clip(line.replace(/^Error:\s*/i, ''), 70);
    }

    // ---------------------------------------------------------------- 2.2.0: agent plan (todo/write) + per-turn cost estimate
    // Everything here is computed in the browser from the session's own events: no network, no credentials.
    /** DeepSeek list prices, CNY per 1M tokens, at PEAK hours (idle hours are half). Source: api-docs.deepseek.com/zh-cn/quick_start/pricing, read 2026-11-22. */
    const PRICE_DATE = '2026-11-22';
    const DEEPSEEK_PRICES = { 'deepseek-flash': { hit: 0.04, miss: 2, out: 8 }, 'deepseek-v4-pro': { hit: 0.3, miss: 9, out: 27 } };
    /** Price row for a provider/model route, or null (non-DeepSeek provider or unknown model -> tokens only). */
    function priceFor(provider, model) {
      if (!/^deepseek/i.test(String(provider || ''))) return null;
      const m = String(model || '').toLowerCase();
      if (DEEPSEEK_PRICES[m]) return DEEPSEEK_PRICES[m];
      if (/^deepseek-v4-flash/.test(m)) return DEEPSEEK_PRICES['deepseek-flash']; // retired names are billed at Flash prices
      return null;
    }
    /** DeepSeek peak hours: Beijing time Mon-Fri 9-12 and 14-18. Public holidays are unknown here, so this may over-estimate. */
    function isPeakCN(t) {
      const d = new Date((typeof t === 'number' ? t : Date.now()) + 8 * 3600e3); const wd = d.getUTCDay(); const hr = d.getUTCHours();
      return wd >= 1 && wd <= 5 && ((hr >= 9 && hr < 12) || (hr >= 14 && hr < 18));
    }
    const nn = (x) => (typeof x === 'number' && isFinite(x) && x > 0 ? x : 0);
    /** Estimated CNY for one assistant/message usage (DSH `inputTokens` is the uncached part), or null when unpriced. */
    function estimateCost(usage, provider, model, t) {
      const p = priceFor(provider, model); if (!p || !usage) return null;
      const k = isPeakCN(t) ? 1 : 0.5;
      return k * ((nn(usage.inputTokens) + nn(usage.cacheWriteTokens)) * p.miss + nn(usage.cacheReadTokens) * p.hit + nn(usage.outputTokens) * p.out) / 1e6;
    }
    function newUsage() { return { calls: 0, input: 0, cacheRead: 0, output: 0, total: 0, cost: 0, priced: 0, unpriced: 0, models: [] }; }
    function addUsage(acc, usage, provider, model, t) {
      if (!acc || !usage || typeof usage !== 'object') return acc;
      const total = nn(usage.totalTokens) || nn(usage.inputTokens) + nn(usage.cacheReadTokens) + nn(usage.cacheWriteTokens) + nn(usage.outputTokens);
      acc.calls++; acc.input += nn(usage.inputTokens) + nn(usage.cacheWriteTokens); acc.cacheRead += nn(usage.cacheReadTokens); acc.output += nn(usage.outputTokens); acc.total += total;
      const c = estimateCost(usage, provider, model, t);
      if (c == null) acc.unpriced++; else { acc.priced++; acc.cost += c; }
      const key = (provider || '?') + '/' + (model || '?'); if (acc.models.indexOf(key) < 0) acc.models.push(key);
      return acc;
    }
    function fmtTokens(n) { n = Math.round(n || 0); return n >= 10000 ? (n / 10000).toFixed(1).replace(/\.0$/, '') + ' 万 token' : n + ' token'; }
    function fmtCost(c) { return c < 0.01 ? '不到 ¥0.01' : '约 ¥' + c.toFixed(2); }
    /** Cost phrase for a turn: money only when every call had a known DeepSeek price, otherwise just tokens. */
    function costPhrase(u) {
      if (!u || !u.calls) return '';
      if (u.priced && !u.unpriced) return fmtCost(u.cost);
      return '用了 ' + fmtTokens(u.total);
    }
    /** Normalize a todo/write payload (always the whole list) into [{content, status}]. */
    function normTodos(list) {
      if (!Array.isArray(list)) return null;
      return list.filter((x) => x && typeof x.content === 'string' && x.content.trim()).map((x) => ({
        content: clip(x.content, 80),
        status: /^(completed|done)$/i.test(x.status || '') ? 'completed' : /^in[_-]?progress$/i.test(x.status || '') ? 'in_progress' : 'pending',
      }));
    }
    /**
     * Wrap-up of a finished turn. todo_write has no "failed" status, so failures are inferred from the turn's steps:
     * a failed step counts unless a later step with the same tool + action succeeded (recovered by a retry).
     */
    function wrapUp(plan, steps) {
      const items = (plan && plan.items) || [];
      const left = items.filter((x) => x.status !== 'completed');
      const fails = []; const list = steps || [];
      list.forEach((st, i) => {
        if (st.status !== 'error') return;
        const key = st.tool + '|' + st.text;
        if (list.slice(i + 1).some((x) => x.status === 'ok' && x.tool + '|' + x.text === key)) return;
        const g = fails.find((f) => f.key === key);
        if (g) g.n++; else fails.push({ key, n: 1, text: String(st.text || st.tool || '').replace(/^正在/, ''), denied: !!st.denied });
      });
      return { total: items.length, done: items.length - left.length, left: left.map((x) => x.content), fails };
    }
    function leftPhrase(w) {
      if (!w || !w.left.length) return '';
      if (w.left.length === 1) return '还剩「' + clip(w.left[0], 20) + '」没做';
      return '还剩 ' + w.left.length + ' 项没做：' + w.left.slice(0, 2).map((x) => clip(x, 12)).join('、') + (w.left.length > 2 ? ' 等' : '');
    }
    function failPhrase(w) {
      if (!w || !w.fails.length) return '';
      const f = w.fails[0];
      const one = clip(f.text, 24) + (f.denied ? ' 被拒绝' : ' 失败') + (f.n > 1 ? ' ' + f.n + ' 次' : '');
      return w.fails.length > 1 ? one + '（共 ' + w.fails.length + ' 处没跑通）' : one;
    }
    let frameSeq = 0;
    /**
     * Pure reducer + display queue for one Session. feed() takes SessionEventLikeEntry objects
     * ({type:'event'|'transient', event}). Live entries enqueue display frames that are each shown
     * for at least `dwellMs`; history entries rebuild state silently.
     */
    /** Error code on a turn/end payload. Official DSH 0.2.2-rc.3+ shape is `reason.error.code` (LlmFailure). */
    function ptcToolName(d) {
      if (!d || typeof d !== 'object') return '';
      if (typeof d.name === 'string' && d.name) return d.name;
      if (typeof d.toolName === 'string' && d.toolName) return d.toolName;
      if (typeof d.tool === 'string' && d.tool) return d.tool;
      return '';
    }
    function ptcCallId(d) {
      if (!d || typeof d !== 'object') return null;
      return d.subCallId || d.callId || d.id || null;
    }
    function turnErrorCode(d) {
      const r = d && d.reason;
      if (r && r.error && typeof r.error.code === 'string') return r.error.code;
      if (d && d.error && typeof d.error.code === 'string') return d.error.code;
      return '';
    }
    function createTracker(opts) {
      // v2 knobs: stepSlowMs = one step/think this long -> sweat (x3 -> tired); loopLongMs = whole turn this long ->
      // tired while thinking, cheer on success; busyN = this many tool calls without thinking in between -> busy;
      // worriedN = this many consecutive failures -> worried.
      const o = Object.assign({ dwellMs: 600, now: () => Date.now(), schedule: (fn, ms) => setTimeout(fn, ms), rules: null, stepSlowMs: 20000, loopLongMs: 120000, busyN: 5, worriedN: 2,
        planBubble: true, planSummary: true, costShow: 'threshold', costThreshold: 0.05 }, opts || {});
      let compiled = compileRules(o.rules || DEFAULT_RULES);
      const S = { turn: 0, active: false, turnStart: 0, turnEnd: 0, steps: [], byCall: new Map(), queue: [], cur: null, curShownAt: 0, version: 0, turns: new Map(), lastSeq: -1, lastLiveAt: 0, outcome: null, subagents: 0,
        round: 0, stepField: false, afterResult: false, burst: 0, failStreak: 0, retries: 0, seenPaths: new Set(), lastFail: null, todoDone: 0,
        plan: null, planEvent: false, usage: newUsage(), wrap: null };
      const listeners = new Set(); let timer = null;
      const emit = () => { S.version++; listeners.forEach((f) => { try { f(); } catch (_e) { /* ignore */ } }); };
      function show(fr) { S.cur = fr; S.curShownAt = o.now(); fr.shownAt = S.curShownAt; }
      function arm() {
        if (timer || !S.queue.length) return;
        const wait = Math.max(0, o.dwellMs - (o.now() - S.curShownAt));
        timer = o.schedule(() => { timer = null; if (S.queue.length) { show(S.queue.shift()); emit(); } arm(); }, wait);
      }
      /** Round = LLM step inside the loop. Prefer the explicit `step` field; else count "model spoke again after a tool result". */
      function bumpRound(d) {
        if (d && typeof d.step === 'number') { S.stepField = true; if (d.step > S.round) S.round = d.step; S.afterResult = false; return; }
        if (!S.stepField && S.afterResult) { S.round++; S.afterResult = false; }
      }
      function push(fr, ctx) {
        fr.id = ++frameSeq; fr.turn = S.turn; fr.round = S.round; fr.eventTime = ctx.time; fr.recvAt = ctx.recvAt;
        if (!ctx.live) { S.queue.length = 0; S.cur = fr; S.curShownAt = 0; return; }
        const last = S.queue[S.queue.length - 1] || S.cur;
        if (last && fr.kind === 'thinking' && last.kind === 'thinking' && last.turn === fr.turn) { last.text = fr.text; return; }
        if (!S.cur || (!S.queue.length && o.now() - S.curShownAt >= o.dwellMs)) show(fr); else { S.queue.push(fr); arm(); }
      }
      function stepFor(id, tool, ctx) {
        let st = id ? S.byCall.get(id) : null; let created = false;
        if (!st) {
          st = { n: S.steps.length + 1, callId: id, tool: tool || '', raw: '', args: {}, status: 'streaming', startAt: ctx.time, recvAt: ctx.recvAt, endAt: 0, result: '', text: '' };
          S.steps.push(st); if (id) S.byCall.set(id, st); created = true;
        }
        return [st, created];
      }
      function finishStep(st) {
        const path = toolPath(st.args);
        let state = stateForTool(st.tool, { ext: extOf(path), command: st.args.command }, compiled);
        // write to a path this session has never read/edited/written -> "create" (decided once, when the path is first known)
        if (st.tool === 'write' && path && st.isNew === undefined) st.isNew = !S.seenPaths.has(path);
        if (st.tool === 'write' && state === 'coding' && st.isNew) state = 'create';
        st.state = state; st.text = actionText(st.tool, st.args);
      }
      const sig = (st) => st.tool + '|' + (st.args.command || st.args.file_path || st.args.path || st.args.pattern || st.args.url || st.args.query || (st.args.queries && st.args.queries[0]) || '');
      function onNewStep(st, ctx) {
        S.burst++; st.round = S.round;
        if (S.lastFail && S.lastFail.sig === sig(st)) st.retry = (S.lastFail.retry || 0) + 1;
        push({ kind: 'tool', step: st, busy: S.burst >= o.busyN }, ctx);
      }
      function feed(entry, live, recvAt) {
        const ev = entry && entry.event; if (!ev || !ev.type) return;
        if (entry.type === 'event' && typeof ev.seq === 'number') { if (ev.seq <= S.lastSeq) return; S.lastSeq = ev.seq; }
        const d = ev.data || {}; const ctx = { live: !!live, time: ev.time || o.now(), recvAt: recvAt || o.now() };
        if (live) S.lastLiveAt = ctx.recvAt;
        switch (ev.type) {
          case 'turn/start': {
            S.turn = d.turn || S.turn + 1; S.active = true; S.turnStart = ctx.time; S.turnEnd = 0; S.outcome = null;
            S.steps = []; S.byCall = new Map(); S.plan = null; S.planEvent = false; S.usage = newUsage(); S.wrap = null;
            S.turns.set(S.turn, { steps: S.steps, startAt: ctx.time, endAt: 0, outcome: null, plan: null, usage: S.usage, wrap: null });
            S.lastTurnRecv = ctx.recvAt; S.round = 1; S.stepField = false; S.afterResult = false; S.burst = 0; S.failStreak = 0; S.retries = 0; S.lastFail = null; S.todoDone = 0;
            push({ kind: 'thinking', state: 'thinking', text: '正在思考…' }, ctx); break;
          }
          case 'assistant/live-chunk': {
            const c = d.chunk || {}; if (!S.active) break;
            if (c.type === 'reasoning-delta' || c.type === 'text-delta' || c.type === 'tool-call-delta') bumpRound(d);
            if (c.type === 'reasoning-delta') { S.burst = 0; push({ kind: 'thinking', state: 'thinking', text: '思考中…' }, ctx); }
            else if (c.type === 'text-delta') { S.burst = 0; push({ kind: 'thinking', state: 'thinking', text: '正在组织回复…' }, ctx); }
            else if (c.type === 'tool-call-delta') {
              const [st, created] = stepFor(c.id, c.name, ctx);
              if (c.name) st.tool = c.name; st.raw += c.argumentsDelta || ''; st.args = partialArgs(st.raw); finishStep(st);
              if (created) { st.partial = true; onNewStep(st, ctx); }
            } else return;
            break;
          }
          case 'tool/call': {
            bumpRound(d);
            const [st, created] = stepFor(d.callId, d.name, ctx);
            st.tool = d.name || st.tool; st.args = partialArgs(d.arguments); if (st.status === 'streaming') st.status = 'running'; finishStep(st);
            if (created) onNewStep(st, ctx);
            else if (S.lastFail && st.retry === undefined && S.lastFail.sig === sig(st)) st.retry = (S.lastFail.retry || 0) + 1;
            break;
          }
          case 'tool/ptc-dispatch-start': { // Program Mode: inner tool started inside run_code
            const name = ptcToolName(d); const id = ptcCallId(d);
            if (!name && !id) break;
            bumpRound(d);
            const [st, created] = stepFor(id, name, ctx);
            st.tool = name || st.tool; st.args = partialArgs(d.arguments ?? d.args ?? d.input); st.ptc = true;
            if (d.parentCallId) st.parentCallId = d.parentCallId;
            if (st.status === 'streaming') st.status = 'running'; finishStep(st);
            if (created) onNewStep(st, ctx);
            else if (S.lastFail && st.retry === undefined && S.lastFail.sig === sig(st)) st.retry = (S.lastFail.retry || 0) + 1;
            break;
          }
          case 'approval/asked': {
            const st = (d.callId && S.byCall.get(d.callId)) || S.steps.filter((x) => x.status === 'running' || x.status === 'streaming').pop();
            if (st) { st.status = 'waiting'; st.approvalId = d.id; }
            push({ kind: 'waiting', state: 'waiting', step: st, text: '等待你批准：' + clip(d.reason || (st && st.text) || d.toolName, 40) }, ctx); break;
          }
          case 'approval/decided': {
            const st = S.steps.find((x) => x.approvalId === d.id);
            if (d.outcome === 'allowed-once') { if (st) st.status = 'running'; push({ kind: 'tool', step: st, text: st ? '已批准 · ' + st.text : '已批准' }, ctx); }
            else { if (st) { st.status = 'error'; st.denied = true; st.result = d.outcome === 'rejected' ? '已拒绝' : '审批' + d.outcome; } push({ kind: 'error', state: 'denied', step: st, text: d.outcome === 'rejected' ? '你拒绝了这一步，换个办法' : '审批未通过（' + d.outcome + '）' }, ctx); }
            break;
          }
          case 'job/registered': { const st = d.toolCall && S.byCall.get(d.toolCall.callId); if (st) st.job = true; break; }
          case 'subagent/catalog': case 'tool-workflow/agent-start': {
            S.subagents++; push({ kind: 'subagent', state: 'subagents', text: '子代理「' + clip(d.label || d.name || '', 24) + '」已启动' }, ctx); break;
          }
          case 'tool/result':
          case 'tool/ptc-dispatch': {
            const ptc = ev.type === 'tool/ptc-dispatch';
            const m = ptc ? { isError: d.isError, content: d.content, error: d.error } : (d.message || {});
            const id = ptc ? ptcCallId(d) : (m.toolCallId || (m.source && m.source.callId));
            const st = S.byCall.get(id); if (!st) break;
            const failed = !!m.isError || (!ptc && shellFailed(st, m));
            st.status = failed ? 'error' : 'ok'; st.endAt = ctx.time; st.result = resultBrief(m) || (failed ? '失败' : '完成');
            S.afterResult = true;
            const path = toolPath(st.args); if (path && /^(read|write|edit|str_replace_editor|apply_patch)$/.test(st.tool)) S.seenPaths.add(path);
            if (failed) {
              S.failStreak++; S.lastFail = { sig: sig(st), retry: st.retry || 0 };
              const worried = S.failStreak >= o.worriedN;
              push({ kind: 'error', state: worried ? 'worried' : 'error', step: st, fails: S.failStreak, text: (worried ? '又失败了（连续 ' + S.failStreak + ' 次）：' : '失败：') + st.result }, ctx);
            } else {
              S.failStreak = 0; if (S.lastFail && S.lastFail.sig === sig(st)) S.lastFail = null;
              let sub = null;
              if (/^(subagent|subagent_fork|subagent_oar|spawn_teammate|wait_agent|team_task_(complete|done|update))$/.test(st.tool)) sub = '子任务完成：' + clip(st.args.description || st.args.prompt || st.result, 30);
              else if (st.tool === 'todo_write' && !S.planEvent && Array.isArray(st.args.todos)) { // pre-todo/write hosts
                const done = st.args.todos.filter((x) => x && /^(completed|done)$/i.test(x.status || '')).length;
                if (done > S.todoDone) sub = '完成一项待办（' + done + '/' + st.args.todos.length + '）';
                S.todoDone = done;
              }
              if (sub) push({ kind: 'subtask', state: 'subtask', step: st, text: sub }, ctx); else emit();
            }
            break;
          }
          case 'todo/write': { // official dsh-tool-todo snapshot: the whole list, replaced on every call
            const items = normTodos(d.todos); if (!items) return;
            const prev = S.plan ? S.plan.items : null;
            S.plan = { items, writes: (S.plan ? S.plan.writes : 0) + 1, at: ctx.time }; S.planEvent = true;
            const rec = S.turns.get(S.turn); if (rec) rec.plan = S.plan;
            const total = items.length; const done = items.filter((x) => x.status === 'completed').length;
            if (o.planBubble && S.active) {
              if (!prev || !prev.length) { if (total) push({ kind: 'plan', state: 'planning', text: '接到 ' + total + ' 件事：' + items.slice(0, 3).map((x) => clip(x.content, 18)).join(' → ') + (total > 3 ? ' …' : '') }, ctx); }
              else {
                const was = new Map(prev.map((x) => [x.content, x.status]));
                const newly = items.filter((x) => x.status === 'completed' && was.get(x.content) !== 'completed');
                if (newly.length) push({ kind: 'subtask', state: 'subtask', text: '勾掉' + (newly.length > 1 ? ' ' + newly.length + ' 项' : '一项') + ' ✓ ' + clip(newly[newly.length - 1].content, 20) + '（' + done + '/' + total + '）' }, ctx);
              }
            }
            S.todoDone = done; break;
          }
          case 'assistant/message': { // per-call provider usage; summed per turn for the cost estimate
            if (!d.usage) return;
            const src = (d.message && d.message.source) || {};
            addUsage(S.usage, d.usage, src.provider, src.model, ctx.time); break;
          }
          case 'llm/retry': S.retries++; push({ kind: 'retry', state: 'retry', text: '模型请求失败，正在重试' + (S.retries > 1 ? '（第 ' + S.retries + ' 次）' : '') }, ctx); break;
          case 'user/interrupt': case 'turn/interrupt': case 'session/interrupt': if (S.active) push({ kind: 'interrupted', state: 'interrupted', text: '收到，马上停下…' }, ctx); break;
          case 'turn/end': {
            const k = (d.reason && d.reason.kind) || 'completed'; const ok = /^(completed|complete|stop|end_turn|done|ok)$/i.test(k);
            const cancelled = /cancel|interrupt|abort/i.test(k);
            // Official DSH shape (0.2.2-rc.3+): data.reason.error.code. Do not treat MALFORMED_RESPONSE as refusal.
            const errCode = turnErrorCode(d);
            const refused = !ok && !cancelled && errCode === 'CONTENT_REFUSED';
            S.active = false; S.turnEnd = ctx.time; S.outcome = ok ? 'ok' : cancelled ? 'cancelled' : refused ? 'refused' : 'error';
            const rec = S.turns.get(S.turn); if (rec) { rec.endAt = ctx.time; rec.outcome = S.outcome; }
            for (const st of S.steps) if (st.status === 'running' || st.status === 'streaming' || st.status === 'waiting') st.status = cancelled || refused ? 'cancelled' : 'error';
            const long = S.turnStart && ctx.time - S.turnStart >= o.loopLongMs;
            const w = S.wrap = wrapUp(S.plan, S.steps); if (rec) { rec.wrap = w; rec.plan = S.plan; rec.usage = S.usage; }
            const u = S.usage; const showCost = o.costShow === 'always' ? u.calls > 0 : o.costShow === 'threshold' ? !!(u.priced && !u.unpriced && u.cost >= o.costThreshold) : false;
            const hasPlan = o.planSummary && w.total > 0; const allClear = ok && hasPlan && !w.left.length && w.total >= 2 && !long;
            const parts = [];
            if (ok) {
              if (hasPlan && w.left.length) parts.push('这轮先到这：' + leftPhrase(w));
              else if (hasPlan) parts.push((long ? '终于搞定！' : '全部搞定') + ' ' + w.done + '/' + w.total + ' ✓');
              else parts.push((long ? '终于搞定！' : '完成') + ' · 共 ' + S.steps.length + ' 步' + (S.round > 1 ? ' · ' + S.round + ' 轮' : '') + (long ? ' · 用时 ' + fmtDur(ctx.time - S.turnStart) : ''));
              if (o.planSummary && w.fails.length) parts.push(failPhrase(w));
            } else if (refused) parts.push('模型拒绝回答这个请求');
            else {
              parts.push(cancelled ? '已中断' : k === 'max-tokens' ? '输出到上限被截断' : '本轮出错（' + k + '）');
              if (hasPlan && w.left.length) parts.push(leftPhrase(w));
            }
            if (showCost) parts.push(costPhrase(u));
            push({ kind: ok ? 'done' : cancelled ? 'interrupted' : refused ? 'refused' : 'error', state: ok ? (long ? 'cheer' : allClear ? 'allclear' : 'done') : cancelled ? 'interrupted' : refused ? 'refused' : 'error',
              text: parts.join(' · ') }, ctx);
            break;
          }
          default: return;
        }
        if (live) emit();
      }
      function reset() { S.plan = null; S.planEvent = false; S.usage = newUsage(); S.wrap = null; S.steps = []; S.byCall = new Map(); S.queue.length = 0; S.cur = null; S.lastSeq = -1; S.active = false; S.turns = new Map(); S.round = 0; S.burst = 0; S.failStreak = 0; S.seenPaths = new Set(); S.lastFail = null; }
      /** Current display: frame state resolved for a tool frame, live step reference. */
      function view() {
        const fr = S.cur; const now = o.now();
        let state = 'idle'; let text = '待机中'; let base = 'idle'; let mood = null; let hint = '';
        if (fr) {
          state = fr.kind === 'tool' ? (fr.step && fr.step.state) || 'tools' : fr.state;
          text = fr.text || (fr.step && fr.step.text) || '';
          base = state;
          if (fr.kind === 'tool' && fr.step && fr.step.retry) { mood = 'retry'; text = '再试一次（第 ' + (fr.step.retry + 1) + ' 次尝试）· ' + fr.step.text; }
          else if (fr.kind === 'tool' && fr.busy) mood = 'busy';
          if (fr.kind === 'tool' && fr.step && fr.step.status === 'waiting') { state = base = 'waiting'; mood = null; }
          if (mood) state = mood;
        }
        // duration escalation (live only, never over waiting/error/one-shot frames, and only for the frame that is "now")
        if (S.active && fr && !S.queue.length && (fr.kind === 'tool' || fr.kind === 'thinking')) {
          const running = fr.kind === 'thinking' || (fr.step && (fr.step.status === 'running' || fr.step.status === 'streaming'));
          const since = fr.kind === 'thinking' ? (fr.shownAt || S.curShownAt || now) : (fr.step.recvAt || fr.shownAt || now);
          const el = running ? now - since : 0; const loop = S.turnStart ? now - S.lastTurnRecv : 0;
          if (running && el >= o.stepSlowMs * 3) { state = 'tired'; mood = 'tired'; }
          else if (running && el >= o.stepSlowMs) { state = 'sweat'; mood = 'sweat'; if (fr.kind === 'thinking') text = '深度思考中…'; }
          else if (fr.kind === 'thinking' && loop >= o.loopLongMs) { state = 'tired'; mood = 'tired'; }
          if (running && el >= o.stepSlowMs / 2) hint = '已 ' + fmtDur(el);
          if (loop >= o.loopLongMs) hint = (hint ? hint + ' · ' : '') + '本轮 ' + fmtDur(loop);
        }
        if (!S.active && fr && (fr.kind === 'done' || fr.kind === 'error' || fr.kind === 'interrupted') && !S.queue.length && now - S.curShownAt > 4000 && S.curShownAt) { state = base = 'idle'; mood = null; text = '待机中'; }
        const seed = fr && fr.step ? fr.step.n : fr ? fr.round || 0 : 0;
        return { state, base, mood, hint, text, seed, round: S.round, frame: fr, active: S.active, turn: S.turn, turnStart: S.turnStart, turnEnd: S.turnEnd, steps: S.steps, queued: S.queue.length, outcome: S.outcome, failStreak: S.failStreak, version: S.version, plan: S.plan, usage: S.usage, wrap: S.wrap };
      }
      return { feed, reset, view, S, setRules: (r) => { compiled = compileRules(r && r.length ? r : DEFAULT_RULES); }, setDwell: (ms) => { o.dwellMs = ms; }, setTiming: (stepSec, loopSec) => { if (stepSec > 0) o.stepSlowMs = stepSec * 1000; if (loopSec > 0) o.loopLongMs = loopSec * 1000; },
        setPlanCost: (p) => { if (!p) return; for (const k of ['planBubble', 'planSummary', 'costShow']) if (p[k] !== undefined) o[k] = p[k]; if (typeof p.costThreshold === 'number' && p.costThreshold >= 0) o.costThreshold = p.costThreshold; }, subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); }, emit };
    }

    // ---------------------------------------------------------------- settings store (shared by every surface)
    const LS_KEY2 = 'dsh-task-mascot:settings:v2';
    const DEFAULT_SETTINGS = { inline: true, dock: true, pet: false, pack: 'dafeiyu', size: 160, cardSize: 96, corner: 'bottom-right', pos: null, rules: null, showChip: true, opacity: 1, dwellMs: 600, sound: false, avoid: true, variants: 'alternate', stepSlowSec: 20, loopLongSec: 120, dex: true, dexPopup: true, dockMode: 'auto',
      planList: true, planSummary: true, planBubble: true, costShow: 'threshold', costThreshold: 0.05 };
    function loadSettings() {
      try {
        const v2 = localStorage.getItem(LS_KEY2);
        if (v2) return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(v2));
        const v1 = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); // migrate v1: `enabled` meant the floating pet
        if (v1) { const m = Object.assign({}, DEFAULT_SETTINGS, v1, { pet: v1.enabled !== false }); delete m.enabled; return m; }
      } catch (_e) { /* fallthrough */ }
      return Object.assign({}, DEFAULT_SETTINGS);
    }
    const store = { value: loadSettings(), subs: new Set() };
    function setSettings(patch) { store.value = Object.assign({}, store.value, patch); try { localStorage.setItem(LS_KEY2, JSON.stringify(store.value)); } catch (_e) { /* ignore */ } store.subs.forEach((f) => f()); }
    function useSettings() {
      const [, force] = React.useState(0);
      React.useEffect(() => { const f = () => force((n) => n + 1); store.subs.add(f); return () => store.subs.delete(f); }, []);
      return store.value;
    }
    function usePackManifest(pack) {
      const [manifest, setManifest] = React.useState(null);
      React.useEffect(() => { let ok = true; fetchManifest(pack).then((m) => { if (ok) setManifest(m); }); return () => { ok = false; }; }, [pack]);
      return manifest;
    }
    const manifests = new Map();
    function fetchManifest(pack) {
      if (!manifests.has(pack)) manifests.set(pack, fetch(API + '/asset?f=' + encodeURIComponent(pack + '/manifest.json')).then((r) => (r.ok ? r.json() : null)).catch(() => null));
      return manifests.get(pack);
    }
    let packsPromise = null;
    function fetchPacks() { packsPromise = packsPromise || fetch(API + '/packs').then((r) => r.json()).then((j) => j.packs || []).catch(() => []); return packsPromise; }
    function assetUrl(pack, file) { return API + '/asset?f=' + encodeURIComponent(pack + '/' + file); }
    function canPlayAlphaWebm() {
      // Safari/iOS decode VP9 but drop the alpha plane -> use animated WebP there.
      const ua = navigator.userAgent || '';
      const safari = /Safari\//.test(ua) && !/(Chrome|Chromium|Edg|OPR|Firefox)\//.test(ua);
      if (safari) return false;
      const v = document.createElement('video');
      return !!v.canPlayType && v.canPlayType('video/webm; codecs="vp09.00.10.08"') !== '' || v.canPlayType('video/webm; codecs="vp9"') !== '';
    }

    // ---------------------------------------------------------------- double-buffered player
    function Player({ pack, manifest, state, size, onOneShotEnd }) {
      const aRef = React.useRef(null); const bRef = React.useRef(null);
      const front = React.useRef(0); const shown = React.useRef(null);
      const useVideo = React.useMemo(() => canPlayAlphaWebm(), []);
      const [imgSrc, setImgSrc] = React.useState(null);
      React.useEffect(() => {
        if (!manifest || !state) return;
        const entry = manifest.states[state]; if (!entry) return;
        const key = pack + '/' + state;
        if (shown.current === key) return;
        if (!useVideo) { setImgSrc(assetUrl(pack, entry.webp || entry.poster)); shown.current = key; return; }
        const vids = [aRef.current, bRef.current]; const back = vids[1 - front.current]; const cur = vids[front.current];
        if (!back) return;
        let cancelled = false;
        back.loop = entry.loop !== false; back.muted = true; back.playsInline = true;
        back.src = assetUrl(pack, entry.webm); back.poster = entry.poster ? assetUrl(pack, entry.poster) : '';
        const swap = () => {
          if (cancelled) return;
          back.play().catch(() => {}).finally(() => {
            if (cancelled) return;
            back.style.opacity = '1'; if (cur) cur.style.opacity = '0';
            front.current = 1 - front.current; shown.current = key;
            setTimeout(() => { if (cur && !cancelled) { cur.pause(); } }, 120);
          });
        };
        // Only reveal the back buffer once a frame is decoded: no blank flash between clips.
        if (back.readyState >= 2) swap(); else back.addEventListener('loadeddata', swap, { once: true });
        return () => { cancelled = true; back.removeEventListener('loadeddata', swap); };
      }, [pack, manifest, state, useVideo]);
      const vstyle = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', transition: 'opacity 90ms linear', pointerEvents: 'none', background: 'transparent' };
      if (!useVideo) return h('img', { src: imgSrc || '', alt: state || '', draggable: false, style: Object.assign({}, vstyle, { position: 'static' }), 'data-mascot-state': state });
      const ended = () => onOneShotEnd && onOneShotEnd();
      return h('div', { style: { position: 'relative', width: size, height: size } },
        h('video', { ref: aRef, muted: true, playsInline: true, autoPlay: true, onEnded: ended, style: Object.assign({}, vstyle, { opacity: 0 }), 'data-buf': 'a' }),
        h('video', { ref: bRef, muted: true, playsInline: true, autoPlay: true, onEnded: ended, style: Object.assign({}, vstyle, { opacity: 0 }), 'data-buf': 'b' }));
    }

    // ---------------------------------------------------------------- v2 surfaces: tracker registry, inline card, dock bar, turn summary, pet
    const STATE_ZH = { idle: '待机', thinking: '思考中', reading: '读文件', search: '搜索', coding: '写代码', editing: '改代码', writingdoc: '写文档', cmd: '跑命令', data: '跑数据', planning: '做计划', subagents: '派子代理', tools: '用工具', summary: '总结', waiting: '等你确认', done: '完成', error: '出错了',
      web: '上网', download: '下载', git: 'Git', test: '跑测试', install: '装依赖', create: '新建文件', delete: '删除', mcp: '调 MCP', memory: '翻记忆', media: '看图', diff: '对比改动',
      retry: '重试', worried: '有点慌', busy: '忙不过来', subtask: '子任务完成', denied: '被拒绝了', interrupted: '被打断', sweat: '有点久', tired: '好累', cheer: '终于搞定', refused: '模型拒答', allclear: '清单全勾',
      cua: '操作电脑', ask: '主动提问', present: '交付成果', document: '写文档', runcode: '跑代码', skill: '加载技能', message: '发消息', plugin: '插件环境',
      coding_b: '写代码（变体 B）', reading_b: '读文件（变体 B）', cmd_b: '跑命令（变体 B）', search_b: '搜索（变体 B）', thinking_b: '思考中（变体 B）', editing_b: '改代码（变体 B）' };
    const STATE_ICON = { thinking: '💭', reading: '📖', search: '🔍', coding: '⌨️', editing: '✏️', writingdoc: '📝', cmd: '💻', data: '📊', planning: '🗂️', subagents: '🤝', tools: '🧰', summary: '📋', waiting: '✋', done: '✅', error: '❌', idle: '😴',
      web: '🌐', download: '⬇️', git: '🌿', test: '🧪', install: '📦', create: '🆕', delete: '🗑️', mcp: '🔌', memory: '🧠', media: '🖼️', diff: '🔀',
      retry: '🔁', worried: '😰', busy: '🌀', subtask: '☑️', denied: '🚫', interrupted: '⏸️', sweat: '💦', tired: '🥱', cheer: '🎉', refused: '🙅', allclear: '🏁',
      cua: '🖥️', ask: '❓', present: '🎁', document: '📄', runcode: '▶️', skill: '📘', message: '💬', plugin: '🧩' };
    /** Pack state to actually play: logical -> resolved (fallbacks) -> A/B variant. */
    function displayState(v, manifest, mode) { return pickVariant(resolveState(v.state, manifest), manifest, v.seed, mode || 'alternate'); }
    const STATUS_MARK = { ok: { c: '#30a46c', m: '✓' }, error: { c: '#e5484d', m: '✗' }, waiting: { c: '#f5a524', m: '⏳' }, running: { c: '#3e63dd', m: '•' }, streaming: { c: '#8e4ec6', m: '…' }, cancelled: { c: '#888', m: '–' } };
    const ReactDOM = require('react-dom');
    const host = { ctx: null, trackers: new Map(), lastLive: null, subs: new Set() };
    const notifyHost = () => host.subs.forEach((f) => f());
    const LAT = (window.__dshMascotLatency = window.__dshMascotLatency || []);
    let actx = null;
    /** Optional short WebAudio cue (off by default): waiting = two rising notes, done = chime, error = low buzz. */
    function cue(kind) {
      try {
        actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const t = actx.currentTime;
        const notes = kind === 'waiting' ? [[660, 0], [880, 0.14]] : kind === 'done' ? [[784, 0], [1046, 0.12]] : [[220, 0], [196, 0.16]];
        for (const [f, dt] of notes) { const o = actx.createOscillator(); const g = actx.createGain(); o.type = kind === 'error' ? 'square' : 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.08, t + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.18); o.connect(g).connect(actx.destination); o.start(t + dt); o.stop(t + dt + 0.2); }
      } catch (_e) { /* audio unavailable */ }
    }
    let cssDone = false;
    function ensureCss() {
      if (cssDone) return; cssDone = true;
      const st = document.createElement('style'); st.setAttribute('data-mascot-css', '');
      st.textContent = '@keyframes dshMascotIn{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}[data-mascot-action]{animation:dshMascotIn .18s ease-out}[data-mascot-card]{transition:border-color .2s}[data-mascot-host-in]{animation:dshMascotIn .22s ease-out}#dsh-task-mascot{transition:transform .25s ease;-webkit-app-region:no-drag}#dsh-task-mascot *{-webkit-app-region:no-drag}[data-mascot-dex-toast],[data-mascot-dex],[data-mascot-dex-popup],.mdx-ov,.mdx-toast,.mdx-grid-ov,.mdx-stage,.mdx-panel,.mdx-head button{-webkit-app-region:no-drag}';
      document.head.appendChild(st);
    }
    function getTracker(sid) {
      if (!sid || !host.ctx || !host.ctx.sessions) return null;
      const have = host.trackers.get(sid); if (have) return have;
      let binding; try { binding = host.ctx.sessions.binding(sid); } catch (_e) { binding = null; }
      if (!binding || !binding.eventSource) return null;
      const sv = store.value;
      const tr = createTracker({ dwellMs: sv.dwellMs, rules: sv.rules, stepSlowMs: (sv.stepSlowSec || 20) * 1000, loopLongMs: (sv.loopLongSec || 120) * 1000,
        planBubble: sv.planBubble !== false, planSummary: sv.planSummary !== false, costShow: sv.costShow || 'threshold', costThreshold: typeof sv.costThreshold === 'number' ? sv.costThreshold : 0.05 }); tr.sid = sid;
      const src = binding.eventSource;
      const replay = (w) => { tr.reset(); for (const e of w.entries || []) tr.feed(e, false); tr.emit(); };
      replay(src.getSnapshot());
      tr.unsub = src.subscribe(() => {
        const w = src.getSnapshot(); const ch = w.change || {}; const recvAt = Date.now();
        if (ch.kind === 'append') { for (const e of ch.entries || []) tr.feed(e, true, recvAt); if (host.lastLive !== tr) { host.lastLive = tr; notifyHost(); } }
        else if (ch.kind === 'replace') replay(w);
      });
      let lastCue = 0; tr.subscribe(() => { const f = tr.S.cur; if (!f || f.id === lastCue || !f.recvAt) return; lastCue = f.id; if (store.value.sound && (f.kind === 'waiting' || f.kind === 'done' || f.kind === 'error')) cue(f.kind); });
      host.trackers.set(sid, tr); notifyHost();
      return tr;
    }
    function useTracker(sid) {
      const [tr, setTr] = React.useState(() => getTracker(sid));
      React.useEffect(() => { if (tr && tr.sid === sid) return undefined; let n = 0; const iv = setInterval(() => { const t = getTracker(sid); if (t || ++n > 40) { clearInterval(iv); if (t) setTr(t); } }, 250); const t0 = getTracker(sid); if (t0) { clearInterval(iv); setTr(t0); } return () => clearInterval(iv); }, [sid]);
      return tr && tr.sid === sid ? tr : null;
    }
    function useView(tr) {
      const [, force] = React.useState(0);
      React.useEffect(() => { if (!tr) return undefined; const un = tr.subscribe(() => force((n) => n + 1)); return un; }, [tr]);
      const v = tr ? tr.view() : null;
      const live = !!(v && (v.active || v.queued || (v.turnEnd && Date.now() - v.turnEnd < 6000)));
      React.useEffect(() => { if (!live) return undefined; const iv = setInterval(() => force((n) => n + 1), 250); return () => clearInterval(iv); }, [live]);
      const s = useSettings();
      React.useEffect(() => { if (tr) { tr.setRules(s.rules); tr.setDwell(s.dwellMs || 600); tr.setTiming(s.stepSlowSec, s.loopLongSec); tr.setPlanCost({ planBubble: s.planBubble !== false, planSummary: s.planSummary !== false, costShow: s.costShow || 'threshold', costThreshold: s.costThreshold }); } }, [tr, s.rules, s.dwellMs, s.stepSlowSec, s.loopLongSec, s.planBubble, s.planSummary, s.costShow, s.costThreshold]);
      return v;
    }
    /** Record event→DOM latency once per (frame, surface). recvAt/eventTime are ms epoch; paint is the next animation frame. */
    function useLatency(v, surface, ref) {
      const fr = v && v.frame;
      React.useLayoutEffect(() => {
        if (!fr || !fr.recvAt || !fr.shownAt) return;
        const key = surface + ':' + fr.id; if (useLatency.seen.has(key)) return; useLatency.seen.add(key);
        const commit = Date.now();
        requestAnimationFrame(() => {
          const paint = Date.now();
          const rec = { surface, frame: fr.id, kind: fr.kind, state: v.state, eventToRecv: fr.eventTime ? fr.recvAt - fr.eventTime : null, queueWait: fr.shownAt - fr.recvAt, shownToCommit: commit - fr.shownAt, recvToPaint: paint - fr.recvAt, eventToPaint: fr.eventTime ? paint - fr.eventTime : null, at: paint };
          LAT.push(rec); if (LAT.length > 2000) LAT.shift();
          if (ref && ref.current) ref.current.setAttribute('data-latency', JSON.stringify(rec));
        });
      }, [fr && fr.id, surface]);
    }
    useLatency.seen = new Set();
    const fmtDur = (ms) => { ms = Math.max(0, ms | 0); const s = Math.floor(ms / 1000); return s < 60 ? (ms / 1000).toFixed(1) + 's' : Math.floor(s / 60) + 'm' + String(s % 60).padStart(2, '0') + 's'; };
    function StepIcons({ steps, max, current }) {
      const list = steps.slice(-(max || 10));
      return h('div', { 'data-mascot-timeline': '', style: { display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center' } },
        steps.length > list.length ? h('span', { style: { fontSize: 11, opacity: 0.6 } }, '+' + (steps.length - list.length)) : null,
        list.map((st) => {
          const mk = STATUS_MARK[st.status] || STATUS_MARK.running; const cur = current && current === st;
          return h('span', { key: st.n, 'data-step': st.n, 'data-status': st.status, title: '第 ' + st.n + ' 步 · ' + st.text + (st.result ? '\n→ ' + st.result : '') + (st.endAt ? '\n用时 ' + fmtDur(st.endAt - st.startAt) : ''),
            style: { position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, borderRadius: 6, fontSize: 12, background: cur ? 'rgba(62,99,221,.16)' : 'rgba(127,127,127,.12)', outline: cur ? '1.5px solid #3e63dd' : 'none' } },
            STATE_ICON[st.state] || '🧰',
            h('span', { style: { position: 'absolute', right: -3, bottom: -3, fontSize: 9, lineHeight: '11px', minWidth: 11, textAlign: 'center', borderRadius: 6, color: '#fff', background: mk.c } }, mk.m));
        }));
    }
    function StepList({ steps }) {
      return h('ol', { 'data-mascot-steplist': '', style: { margin: '6px 0 0', padding: '0 0 0 18px', fontSize: 12, lineHeight: 1.6, maxHeight: 220, overflow: 'auto' } },
        steps.map((st) => h('li', { key: st.n, 'data-status': st.status, style: { color: st.status === 'error' ? '#e5484d' : 'inherit' } },
          (STATE_ICON[st.state] || '🧰') + ' ' + st.text + (st.result ? ' → ' + clip(st.result, 60) : '') + (st.endAt ? '（' + fmtDur(st.endAt - st.startAt) + '）' : st.status === 'waiting' ? '（等待批准）' : ''))));
    }
    const PLAN_MARK = { completed: { m: '☑', c: '#30a46c' }, in_progress: { m: '▶', c: '#3e63dd' }, pending: { m: '☐', c: 'inherit' } };
    /** The agent's own checklist (latest todo/write). At most `max` rows; the rest collapse into "+N". */
    function PlanList({ plan, max }) {
      const items = (plan && plan.items) || []; if (!items.length) return null;
      const done = items.filter((x) => x.status === 'completed').length;
      const lim = max || 5; const shown = items.length > lim ? items.slice(0, lim) : items;
      return h('div', { 'data-mascot-plan': done + '/' + items.length, style: { fontSize: 12, lineHeight: 1.55, marginTop: 2 } },
        h('div', { style: { fontSize: 11, opacity: 0.7 } }, 'Agent 待办 ' + done + '/' + items.length),
        h('ul', { style: { listStyle: 'none', margin: 0, padding: 0 } }, shown.map((x, i) => {
          const mk = PLAN_MARK[x.status] || PLAN_MARK.pending;
          return h('li', { key: i, 'data-plan-status': x.status, style: { display: 'flex', gap: 6, alignItems: 'baseline', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: x.status === 'in_progress' ? 600 : 400, opacity: x.status === 'completed' ? 0.65 : 1 } },
            h('span', { style: { color: mk.c, flex: 'none' } }, mk.m),
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: x.status === 'completed' ? 'line-through' : 'none' } }, x.content));
        }), items.length > shown.length ? h('li', { style: { opacity: 0.6 } }, '+' + (items.length - shown.length) + ' 项') : null));
    }
    function CardBody({ v, size, compact, manifest, pack, surface }) {
      const ref = React.useRef(null); useLatency(v, surface, ref); ensureCss();
      const [open, setOpen] = React.useState(false);
      const now = Date.now(); const fr = v.frame || {}; const st = fr.step;
      const cs = useSettings(); const resolved = displayState(v, manifest, cs.variants);
      useDexUnlock(v.state);
      const plan = cs.planList !== false && v.plan && v.plan.items && v.plan.items.length ? v.plan : null;
      const stepNo = st ? st.n : v.steps.length;
      const stepElapsed = st ? (st.endAt || (v.active ? now : v.turnEnd || now)) - st.startAt : 0;
      const turnElapsed = v.turnStart ? (v.active ? now : v.turnEnd || now) - v.turnStart : 0;
      const lastDone = v.steps.slice().reverse().find((x) => x.status === 'ok' || x.status === 'error');
      const tone = /^(error|worried|denied|refused)$/.test(v.state) ? '#e5484d' : /^(waiting|interrupted|sweat|tired|retry|ask)$/.test(v.state) ? '#f5a524' : /^(done|cheer|subtask|allclear|present)$/.test(v.state) ? '#30a46c' : '#3e63dd';
      return h('div', { onClick: compact ? undefined : () => setOpen((x) => !x), title: compact ? undefined : '点击展开/收起本轮全部步骤', style: { cursor: compact ? 'default' : 'pointer' } }, h('div', { ref, 'data-mascot-card': surface, 'data-state': v.state, 'data-resolved': resolved || '', 'data-step': stepNo, 'data-queued': v.queued, 'data-round': v.round || 0, 'data-mood': v.mood || '',
        style: { display: 'flex', gap: compact ? 10 : 14, alignItems: 'center', padding: compact ? '6px 10px' : '10px 14px', borderRadius: 12, border: '1px solid ' + tone + '55', background: 'var(--dsw-alias-bg-l1, rgba(127,127,127,.06))', boxShadow: '0 1px 6px rgba(0,0,0,.06)', font: '13px/1.45 system-ui, sans-serif', color: 'inherit', maxWidth: '100%' } },
        h('div', { style: { flex: 'none', width: size, height: size } }, manifest ? h(Player, { pack, manifest, state: resolved, size }) : null),
        h('div', { style: { minWidth: 0, flex: 1, display: 'flex', flexDirection: compact ? 'row' : 'column', gap: compact ? 12 : 4, alignItems: compact ? 'center' : 'stretch' } },
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'baseline', minWidth: 0, flex: compact ? '1 1 auto' : 'none' } },
            h('span', { style: { flex: 'none', fontSize: 11, padding: '0 6px', borderRadius: 8, color: '#fff', background: tone } }, STATE_ZH[v.state] || v.state),
            h('span', { key: v.text, 'data-mascot-action': '', style: { fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, v.text || '')),
          h('div', { style: { display: 'flex', gap: 10, fontSize: 12, opacity: 0.75, flex: 'none', whiteSpace: 'nowrap' } },
            v.round > 1 ? h('span', { 'data-mascot-round': '', title: 'Agent 循环轮次（模型第几次发言）' }, '第 ' + v.round + ' 轮') : null,
            stepNo ? h('span', { 'data-mascot-stepno': '' }, '第 ' + stepNo + ' 步') : null,
            st ? h('span', null, '本步 ' + fmtDur(stepElapsed)) : null,
            turnElapsed ? h('span', { 'data-mascot-elapsed': '' }, '总计 ' + fmtDur(turnElapsed)) : null,
            v.queued ? h('span', { title: '排队等待展示的步骤' }, '队列 ' + v.queued) : null,
            compact && plan ? h('span', { 'data-mascot-plan-chip': '', title: plan.items.map((x) => (x.status === 'completed' ? '☑ ' : '☐ ') + x.content).join('\n') }, '☑ ' + plan.items.filter((x) => x.status === 'completed').length + '/' + plan.items.length) : null,
            v.hint ? h('span', { 'data-mascot-hint': '', style: { opacity: 0.8, fontStyle: 'italic' } }, '⏱ ' + v.hint) : null),
          !compact && v.steps.length ? h(StepIcons, { steps: v.steps, max: 14, current: st }) : null,
          compact && v.steps.length ? h(StepIcons, { steps: v.steps, max: 8, current: st }) : null,
          !compact && plan ? h(PlanList, { plan, max: 5 }) : null,
          !compact && lastDone ? h('div', { 'data-mascot-result': lastDone.status, style: { fontSize: 12, color: lastDone.status === 'error' ? '#e5484d' : '#30a46c', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
            (lastDone.status === 'error' ? '✗ ' : '✓ ') + '第 ' + lastDone.n + ' 步 ' + clip(lastDone.text, 24) + ' → ' + (lastDone.result || (lastDone.status === 'ok' ? '完成' : '失败'))) : null)),
        open && !compact && v.steps.length ? h(StepList, { steps: v.steps }) : null);
    }
    /** Align a surface to the chat column: same width as the composer card, centred. */
    function fitToColumn(el, sid) {
      if (!el) return;
      const root = document.querySelector('[data-conversation-session="' + sid + '"]') || document;
      const bar = root.querySelector('[data-slot="conversation.composer.bar"] > *') || root.querySelector('[data-slot="conversation.composer.bar"]');
      const w = bar && bar.getBoundingClientRect().width;
      if (w > 200) { el.style.maxWidth = Math.round(w) + 'px'; el.style.marginLeft = 'auto'; el.style.marginRight = 'auto'; el.style.boxSizing = 'border-box'; }
    }
    /**
     * Dock bar vs inline card: both show the same live step, so by default ('auto') the dock bar only appears
     * when the inline card is off, missing, or scrolled out of view. 'always' restores the old both-at-once behaviour.
     */
    function dockShouldShow(o) {
      if (!o.dock || !o.live) return false;
      if (o.dockMode === 'always' || !o.inline) return true;
      return !o.inlineInView;
    }
    const inlineVis = { m: new Map(), subs: new Set() };
    function setInlineInView(sid, val) { if (!!inlineVis.m.get(sid) === !!val) return; inlineVis.m.set(sid, !!val); inlineVis.subs.forEach((f) => f()); }
    function useInlineInView(sid) {
      const [, force] = React.useState(0);
      React.useEffect(() => { const f = () => force((n) => n + 1); inlineVis.subs.add(f); return () => inlineVis.subs.delete(f); }, []);
      return !!inlineVis.m.get(sid);
    }
    /** Fallback when IntersectionObserver is unavailable: is `el` inside the viewport and every clipping ancestor? */
    function rectInView(el) {
      if (!el || !el.isConnected) return false;
      let r = el.getBoundingClientRect(); if (r.height < 2) return false;
      let top = Math.max(r.top, 0), bottom = Math.min(r.bottom, window.innerHeight);
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const ov = getComputedStyle(n).overflowY; if (!/(auto|scroll|hidden|clip)/.test(ov)) continue;
        const a = n.getBoundingClientRect(); top = Math.max(top, a.top); bottom = Math.min(bottom, a.bottom);
      }
      return bottom - top >= Math.min(32, r.height * 0.5);
    }
    const showLive = (v) => !!v && (v.active || v.queued > 0 || (v.turnEnd && Date.now() - v.turnEnd < 4500) || (v.frame && v.frame.shownAt && Date.now() - v.frame.shownAt < 600));
    /** Inline card: portalled into the chat column right after the last row, i.e. at the active step. */
    function InlineCard({ sid }) {
      const s = useSettings(); const tr = useTracker(sid); const v = useView(tr); const manifest = usePackManifest(s.pack);
      const [el, setEl] = React.useState(null);
      const visible = s.inline && showLive(v);
      React.useEffect(() => {
        if (!visible) return undefined;
        const box = document.createElement('div'); box.setAttribute('data-mascot-inline-host', sid); box.style.cssText = 'padding:4px 0 12px;'; box.setAttribute('data-mascot-host-in', '');
        const place = () => {
          const tail = document.querySelector('[data-conversation-session="' + sid + '"] [data-chat-following-tail]');
          if (!tail) return;
          if (box.parentNode !== tail.parentNode || box.previousSibling !== tail) tail.parentNode.insertBefore(box, tail.nextSibling);
          fitToColumn(box, sid);
        };
        let io = null;
        if (typeof IntersectionObserver === 'function') {
          io = new IntersectionObserver((ents) => { const e = ents[ents.length - 1]; setInlineInView(sid, !!(e && e.isIntersecting && e.intersectionRect.height >= Math.min(32, e.boundingClientRect.height * 0.5))); }, { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
          io.observe(box);
        }
        place(); setEl(box); const iv = setInterval(() => { place(); if (!io) setInlineInView(sid, rectInView(box)); }, 500);
        if (!io) setInlineInView(sid, rectInView(box));
        return () => { clearInterval(iv); if (io) io.disconnect(); box.remove(); setEl(null); setInlineInView(sid, false); };
      }, [visible, sid]);
      if (!visible || !el || !v) return null;
      return ReactDOM.createPortal(h(CardBody, { v, size: s.cardSize || 96, manifest, pack: s.pack, surface: 'inline' }), el);
    }
    function DockBar({ sid }) {
      const s = useSettings(); const tr = useTracker(sid); const v = useView(tr); const manifest = usePackManifest(s.pack);
      const ref = React.useRef(null); const inlineInView = useInlineInView(sid);
      React.useLayoutEffect(() => { fitToColumn(ref.current, sid); });
      if (!dockShouldShow({ dock: s.dock, inline: s.inline, dockMode: s.dockMode, live: showLive(v), inlineInView })) return null;
      return h('div', { ref, 'data-mascot-dock': sid, style: { padding: '0 0 6px' } }, h(CardBody, { v, size: 40, compact: true, manifest, pack: s.pack, surface: 'dock' }));
    }
    function SessionSurfaces(props) {
      const sid = props.sid;
      return h(React.Fragment, null, h(InlineCard, { sid }), h(DockBar, { sid }));
    }
    /** Completed-turn summary in the turn's tail (data comes from the tracker's per-turn record). */
    function TurnSummary(props) {
      const s = useSettings(); const tr = useTracker(props.sid); useView(tr); const [open, setOpen] = React.useState(false);
      const turnNo = props.turn && typeof props.turn === 'object' ? props.turn.turn : props.turn;
      if (!s.inline || !tr) return null;
      const rec = tr.S.turns.get(turnNo); if (!rec || !rec.endAt || !rec.steps.length) return null;
      const ok = rec.steps.filter((x) => x.status === 'ok').length; const bad = rec.steps.filter((x) => x.status === 'error').length;
      return h('div', { 'data-mascot-turn-summary': turnNo, onClick: () => setOpen((x) => !x), title: '点击查看本轮每一步', style: { cursor: 'pointer', font: '12px system-ui, sans-serif', opacity: 0.85, padding: '4px 0' } }, h('div', { style: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' } },
        h('span', null, (rec.outcome === 'ok' ? '✅' : rec.outcome === 'refused' ? '😰' : '❌') + ' 本轮 ' + rec.steps.length + ' 步 · 用时 ' + fmtDur(rec.endAt - rec.startAt) + ' · 成功 ' + ok + (bad ? ' · 失败 ' + bad : '')),
        s.costShow !== 'off' && rec.usage && rec.usage.calls ? h('span', { 'data-mascot-cost': rec.usage.priced && !rec.usage.unpriced ? rec.usage.cost.toFixed(4) : 'tokens', title: '按 DeepSeek 官方单价（' + PRICE_DATE + '）和峰谷时段估算，仅供参考\n输入（未命中缓存）' + fmtTokens(rec.usage.input) + ' · 缓存命中 ' + fmtTokens(rec.usage.cacheRead) + ' · 输出 ' + fmtTokens(rec.usage.output) + '\n' + rec.usage.models.join(', ') }, '· ' + costPhrase(rec.usage)) : null,
        s.planSummary !== false && rec.wrap && rec.wrap.total ? h('span', { 'data-mascot-wrap': rec.wrap.left.length ? 'left' : 'clear', style: { color: rec.wrap.left.length ? '#f5a524' : '#30a46c' } }, rec.wrap.left.length ? '· ' + leftPhrase(rec.wrap) : '· 待办 ' + rec.wrap.done + '/' + rec.wrap.total + ' ✓') : null,
        h(StepIcons, { steps: rec.steps, max: 24 }), h('span', { style: { opacity: 0.6 } }, open ? '收起 ▲' : '回放 ▼')),
        open && rec.plan && s.planList !== false ? h(PlanList, { plan: rec.plan, max: 20 }) : null,
        open ? h(StepList, { steps: rec.steps }) : null);
    }
    // ---- floating pet (follows whichever bound session produced the latest live event)
    function useActivity(useSessions) {
      const machineRef = React.useRef(null);
      if (!machineRef.current) machineRef.current = createMachine({ rules: store.value.rules });
      const m = machineRef.current;
      const settings = useSettings();
      React.useEffect(() => { m.setRules(settings.rules); }, [settings.rules]);
      const [, setTick] = React.useState(0);
      React.useEffect(() => { const iv = setInterval(() => setTick((n) => n + 1), 500); return () => clearInterval(iv); }, []);
      const status = useSessions ? useSessions((s) => {
        let running = false; let pending = null;
        for (const row of Object.values((s && s.byId) || {})) {
          const ss = row.sessionStatus || row.status || row;
          if (ss && ss.running) running = true;
          if (ss && ss.pendingInteraction) pending = ss.pendingInteraction.kind || 'pending';
        }
        return (running ? 'R' : '-') + '|' + (pending || '');
      }) : '-|';
      React.useEffect(() => { const [r, p] = String(status).split('|'); m.feedStatus({ running: r === 'R', pendingInteraction: p ? { kind: p } : null, source: 'status' }); setTick((n) => n + 1); }, [status]);
      return m.current();
    }
    function MascotOverlay(props) {
      const settings = useSettings();
      const [, force] = React.useState(0);
      React.useEffect(() => { const f = () => force((n) => n + 1); host.subs.add(f); return () => host.subs.delete(f); }, []);
      const tr = host.lastLive; const v = useView(tr);
      const coarse = useActivity(props.useSessions);
      const act = v ? { state: v.state, label: v.text } : { state: coarse.state, label: coarse.label };
      const manifest = usePackManifest(settings.pack);
      const ref = React.useRef(null); useLatency(v, 'pet', ref);
      useDexUnlock(settings.pet ? act.state : null);
      const drag = React.useRef(null);
      const [pos, setPos] = React.useState(settings.pos);
      React.useEffect(() => { setPos(settings.pos); }, [settings.pos]);
      const [dodge, setDodge] = React.useState(0);
      React.useEffect(() => {
        if (!settings.pet || settings.avoid === false) return undefined;
        const iv = setInterval(() => {
          const me = ref.current; if (!me) return; const r = me.getBoundingClientRect(); const base = r.top - dodge;
          let need = 0;
          for (const b of document.querySelectorAll('button, [role=button], textarea, [data-composer-input]')) {
            if (me.contains(b)) continue; const q = b.getBoundingClientRect(); if (!q.width) continue;
            const hit = q.left < r.right && q.right > r.left && q.top < base + r.height && q.bottom > base;
            if (hit) need = Math.min(need, q.top - (base + r.height) - 8);
          }
          if (Math.abs(need - dodge) > 2) setDodge(Math.max(need, -base));
        }, 400);
        return () => clearInterval(iv);
      }, [settings.pet, settings.avoid, dodge]);
      if (!settings.pet || !manifest) return null;
      const resolved = v ? displayState(v, manifest, settings.variants) : resolveState(act.state, manifest);
      const size = Math.max(64, Math.min(480, settings.size | 0));
      const anchor = pos ? { left: pos.x, top: pos.y } : ({ 'bottom-right': { right: 24, bottom: 96 }, 'bottom-left': { left: 24, bottom: 96 }, 'top-right': { right: 24, top: 64 }, 'top-left': { left: 24, top: 64 } }[settings.corner] || { right: 24, bottom: 96 });
      const onDown = (e) => { if (e.button !== 0) return; const el = e.currentTarget; const r = el.getBoundingClientRect(); drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }; el.setPointerCapture(e.pointerId); };
      const onMove = (e) => { if (!drag.current) return; drag.current.moved = true; setPos({ x: Math.max(0, Math.min(window.innerWidth - size, e.clientX - drag.current.dx)), y: Math.max(0, Math.min(window.innerHeight - size, e.clientY - drag.current.dy)) }); };
      const onUp = () => { if (drag.current && drag.current.moved && pos) setSettings({ pos }); drag.current = null; };
      return h('div', {
        id: 'dsh-task-mascot', ref, 'data-state': act.state, 'data-resolved': resolved || '', 'data-pack': settings.pack,
        onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onDoubleClick: () => setSettings({ pos: null }), onContextMenu: (e) => { e.preventDefault(); dexOpen(); },
        title: (STATE_ZH[act.state] || act.state) + ' · ' + (act.label || '') + '\n拖动移动，双击归位，右键打开图鉴',
        style: Object.assign({ position: 'fixed', zIndex: 2147483000, width: size, height: size, cursor: 'grab', userSelect: 'none', touchAction: 'none', opacity: settings.opacity, transform: dodge ? 'translateY(' + dodge + 'px)' : 'none', WebkitAppRegion: 'no-drag' }, anchor), 'data-dodge': dodge,
      },
        h(Player, { pack: settings.pack, manifest, state: resolved, size }),
        settings.showChip ? h('div', { 'data-mascot-chip': '', style: { position: 'absolute', left: '50%', bottom: -6, transform: 'translateX(-50%)', maxWidth: size, boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', font: '12px/18px system-ui, sans-serif', padding: '0 8px', borderRadius: 9, background: /^(error|worried|denied|refused)$/.test(act.state) ? '#e5484d' : act.state === 'waiting' ? '#f5a524' : 'rgba(30,30,40,.72)', color: '#fff', whiteSpace: 'nowrap', pointerEvents: 'none' } },
          v && v.text ? v.text : (STATE_ZH[act.state] || act.state)) : null);
    }

    // ---------------------------------------------------------------- 图鉴 Dex (大肥鱼 public set)
    // Each logical state the mascot enters lights one card; first unlock pops a "新解锁！" animation.
    const DEX_KEY = 'dsh-mascot-dex:public'; const DEX_PACK = 'dafeiyu';
    const DEX_CSS = ".mdx-ov,.mdx-toast,.mdx-grid-ov,.mdx-stage,.mdx-panel,.mdx-head button,[data-mascot-dex-toast],[data-mascot-dex],[data-mascot-dex-popup]{-webkit-app-region:no-drag}.mdx-ov{position:fixed;inset:0;pointer-events:none;display:flex;align-items:center;justify-content:center;background:rgba(18,22,40,.35);animation:mdxk-ovIn .35s ease-out both;z-index:2147483600}.mdx-ov.mdx-out{animation:mdxk-ovOut .35s ease-in both}@keyframes mdxk-ovIn{from{opacity:0}}@keyframes mdxk-ovOut{to{opacity:0}}.mdx-stage{position:relative;pointer-events:auto;cursor:pointer;width:420px;height:520px;display:flex;flex-direction:column;align-items:center}.mdx-rays{position:absolute;left:50%;top:44%;width:760px;height:760px;margin:-380px 0 0 -380px;border-radius:50%; background:repeating-conic-gradient(from 0deg,var(--c2) 0 8deg,transparent 8deg 22deg);mask:radial-gradient(circle,#000 18%,transparent 62%);-webkit-mask:radial-gradient(circle,#000 18%,transparent 62%); opacity:0;animation:mdxk-rayIn .6s .45s ease-out forwards,mdxk-spin 14s .45s linear infinite}@keyframes mdxk-rayIn{to{opacity:.55}}@keyframes mdxk-spin{to{transform:rotate(360deg)}}.mdx-ring{position:absolute;left:50%;top:44%;width:40px;height:40px;margin:-20px;border-radius:50%;border:6px solid var(--c1);opacity:0;animation:mdxk-ring .9s .55s cubic-bezier(.1,.7,.3,1) forwards}@keyframes mdxk-ring{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(11)}}.mdx-ribbon{position:relative;z-index:2;margin-bottom:14px;padding:8px 26px;border-radius:999px;background:linear-gradient(90deg,var(--c1),var(--c2));color:#fff;font-weight:900;font-size:22px;letter-spacing:4px;box-shadow:0 8px 24px rgba(0,0,0,.25); opacity:0;animation:mdxk-ribbon .55s .75s cubic-bezier(.2,1.6,.4,1) forwards}@keyframes mdxk-ribbon{from{opacity:0;transform:translateY(-24px) scale(.6)}to{opacity:1;transform:none}}.mdx-flip{position:relative;z-index:2;width:240px;height:312px;perspective:900px;animation:mdxk-drop .5s cubic-bezier(.2,1.4,.4,1) both}@keyframes mdxk-drop{from{transform:translateY(60px) scale(.5);opacity:0}}.mdx-flip .mdx-in{position:absolute;inset:0;transform-style:preserve-3d;animation:mdxk-flip .7s .4s cubic-bezier(.5,0,.2,1.2) both}@keyframes mdxk-flip{from{transform:rotateY(0)}to{transform:rotateY(180deg)}}.mdx-flip img,.mdx-flip .mdx-front{position:absolute;inset:0;width:100%;height:100%;backface-visibility:hidden}.mdx-flip .mdx-front{transform:rotateY(180deg)}.mdx-flip .mdx-front img{position:absolute;inset:0}.mdx-flip video{position:absolute;left:50%;top:30px;width:190px;height:190px;margin-left:-95px;opacity:0;animation:mdxk-fadeV .4s 1.2s forwards}@keyframes mdxk-fadeV{to{opacity:1}}.mdx-flip .mdx-shine{position:absolute;inset:6px 6px 14px;border-radius:24px;overflow:hidden;pointer-events:none}.mdx-flip .mdx-shine:after{content:\"\";position:absolute;top:-50%;left:-80%;width:50%;height:200%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.85),transparent);transform:rotate(12deg);animation:mdxk-shine 1s 1.15s ease-in-out forwards}@keyframes mdxk-shine{to{left:150%}}.mdx-cap{position:relative;z-index:2;margin-top:16px;color:#fff;text-align:center;opacity:0;animation:mdxk-capIn .5s 1.1s ease-out forwards}.mdx-cap b{font-size:20px}.mdx-cap small{display:block;opacity:.8;margin-top:4px;font-size:13px}@keyframes mdxk-capIn{from{opacity:0;transform:translateY(10px)}to{opacity:1}}.mdx-spark{position:absolute;left:50%;top:44%;width:10px;height:10px;margin:-5px;border-radius:2px;background:var(--c);opacity:0;z-index:3;animation:mdxk-spark 1.1s var(--d) cubic-bezier(.1,.8,.3,1) forwards}@keyframes mdxk-spark{0%{opacity:1;transform:translate(0,0) rotate(0) scale(1)}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r)) scale(.4)}}@media (prefers-reduced-motion:reduce){.mdx-ov *{animation-duration:.01s!important;animation-delay:0s!important}}.mdx-grid-ov{position:fixed;inset:0;z-index:2147483500;background:rgba(18,22,40,.55);display:flex;align-items:center;justify-content:center}.mdx-panel{background:#F7F8FB;color:#1F2A44;border-radius:16px;width:min(1100px,94vw);max-height:90vh;overflow:auto;padding:18px 22px;font:14px system-ui,sans-serif}.mdx-head{display:flex;gap:14px;align-items:center;margin-bottom:12px}.mdx-head b{font-size:20px}.mdx-bar{flex:1;max-width:300px;height:8px;border-radius:5px;background:#E3E6EE;overflow:hidden}.mdx-bar i{display:block;height:100%;background:linear-gradient(90deg,#7C5CFF,#2F7BFF,#0FA3A3)}.mdx-head button{border:0;border-radius:8px;padding:6px 12px;background:#1F2A44;color:#fff;cursor:pointer}.mdx-grid{display:grid;grid-template-columns:repeat(auto-fill,120px);gap:10px;justify-content:center}.mdx-grid img{width:120px;height:156px;display:block}.mdx-grid img.on{cursor:pointer}.mdx-foot{margin-top:10px;font-size:11px;opacity:.6;text-align:center}.mdx-toast{position:fixed;top:64px;right:392px;left:auto;z-index:2147483400;display:flex;gap:10px;align-items:center;max-width:340px;padding:8px 12px 8px 8px;border-radius:14px;background:rgba(255,255,255,.96);color:#1F2A44;box-shadow:0 6px 24px rgba(0,0,0,.18);font:13px/1.4 system-ui,sans-serif;cursor:pointer;animation:mdxk-tIn .3s ease-out both}.mdx-toast.mdx-out{animation:mdxk-tOut .3s ease-in both}@keyframes mdxk-tIn{from{opacity:0;transform:translateY(-10px)}}@keyframes mdxk-tOut{to{opacity:0;transform:translateY(-10px)}}.mdx-toast .mdx-th{display:flex;flex:none}.mdx-toast .mdx-th img{width:40px;height:52px;margin-left:-14px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.2))}.mdx-toast .mdx-th img:first-child{margin-left:0}.mdx-toast b{display:block;font-size:13px}.mdx-toast span{display:block;font-size:12px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px}@media (prefers-reduced-motion:reduce){.mdx-toast{animation:none}}@media (max-width:760px){.mdx-toast{right:auto;left:12px;max-width:calc(100vw - 24px)}}";
    const dex = { m: null, p: null, lit: null, subs: new Set(), toast: null };
    function dexLit() { if (!dex.lit) { try { dex.lit = new Set(JSON.parse(localStorage.getItem(DEX_KEY) || '[]')); } catch (_e) { dex.lit = new Set(); } } return dex.lit; }
    function dexSave() { try { localStorage.setItem(DEX_KEY, JSON.stringify([...dexLit()])); } catch (_e) { /* ignore */ } dex.subs.forEach((f) => f()); }
    function dexLoad() { dex.p = dex.p || fetch(assetUrl(DEX_PACK, 'dex/manifest.json')).then((r) => r.json()).then((m) => { dex.m = m; return m; }).catch(() => null); return dex.p; }
    function dexCss() { if (document.getElementById('mdx-css')) return; const s = document.createElement('style'); s.id = 'mdx-css'; s.textContent = DEX_CSS; document.head.appendChild(s); }
    const dexImg = (f) => assetUrl(DEX_PACK, 'dex/' + f);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function dexPopup(e, replay) {
      dexCss(); const g = (dex.m.groups || {})[e.group] || { color: '#4C5BD4' }; const c1 = g.color;
      const ov = document.createElement('div'); ov.className = 'mdx-ov'; ov.setAttribute('data-mascot-dex-popup', e.id);
      ov.style.setProperty('--c1', c1); ov.style.setProperty('--c2', c1 + '88'); let sp = '';
      for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + Math.random() * 0.3; const r = 150 + Math.random() * 120; sp += '<i class="mdx-spark" style="--c:' + (i % 3 ? c1 : '#FFD43B') + ';--x:' + (Math.cos(a) * r).toFixed(0) + 'px;--y:' + (Math.sin(a) * r).toFixed(0) + 'px;--r:' + (Math.random() * 540).toFixed(0) + 'deg;--d:' + (0.55 + Math.random() * 0.15).toFixed(2) + 's"></i>'; }
      ov.innerHTML = '<div class="mdx-stage"><div class="mdx-rays"></div><div class="mdx-ring"></div>' + sp + '<div class="mdx-ribbon">' + (replay ? '图鉴' : '新解锁！') + '</div>' +
        '<div class="mdx-flip"><div class="mdx-in"><img src="' + dexImg(e['locked@2x']) + '"><div class="mdx-front"><img src="' + dexImg(e['lit@2x']) + '"><video src="' + assetUrl(DEX_PACK, (e.artSourceState || e.id) + '.webm') + '" autoplay loop muted playsinline onerror="this.remove()"></video><div class="mdx-shine"></div></div></div></div>' +
        '<div class="mdx-cap"><b>#' + String(e.index).padStart(2, '0') + ' ' + esc(e.label) + '</b><small>' + esc(e.flavor || e.trigger) + '</small></div></div>';
      document.body.appendChild(ov);
      return new Promise((res) => { let done = false; const close = () => { if (done) return; done = true; ov.classList.add('mdx-out'); setTimeout(() => { ov.remove(); res(); }, 350); }; const st = ov.querySelector('.mdx-stage'); if (st) st.onclick = close; setTimeout(close, 3400); });
    }
    /** Toast copy for one or more unlocks that arrived close together (merged into a single toast). */
    function dexToastText(items) {
      const labels = items.map((e) => e.label);
      return { title: items.length > 1 ? '新解锁 ×' + items.length : '新解锁！#' + String(items[0].index).padStart(2, '0'), line: labels.length > 4 ? labels.slice(0, 4).join('、') + ' 等' : labels.join('、') };
    }
    /**
     * Unlock toast box: stay at the top of the chat, left of the DSH Environment card
     * (`[data-session-panel]`, ~300–360px on the right) and clear of the conversation centre.
     * `panel` is a DOMRect-like {left,width,height} or null when the card is closed.
     */
    function dexToastPos(o) {
      o = o || {};
      const vw = Math.max(0, o.vw || 1280);
      const toastW = Math.min(Math.max(160, o.toastW || 320), Math.max(160, vw - 24));
      let top = 64; const gap = 12; const minLeft = Math.max(12, o.minLeft || 12);
      const panel = o.panel;
      // Default inset matches CSS `right: 392px`: DSH Environment card is ~300–360px on the right.
      let rightEdge = vw - 392;
      if (panel && panel.width > 40 && panel.height > 40 && panel.left < vw - 8) rightEdge = Math.min(vw - 24, panel.left - gap);
      let left = rightEdge - toastW;
      if (left < minLeft) left = minLeft;
      if (left + toastW > vw - 12) left = Math.max(minLeft, vw - 12 - toastW);
      if (panel && left + toastW > panel.left - gap) {
        // Not enough room beside the card (narrow overlay): sit just under it, still on the left.
        top = Math.max(64, Math.round((panel.top || 12) + panel.height + 8));
        left = minLeft;
      }
      return { top, left: Math.round(left) };
    }
    function readSessionPanelRect() {
      if (typeof document === 'undefined') return null;
      const panel = document.querySelector('[data-session-panel]');
      if (!panel) return null;
      const r = panel.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) return null;
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    function placeDexToast(el) {
      if (!el || typeof window === 'undefined') return;
      const pos = dexToastPos({ vw: window.innerWidth, toastW: el.offsetWidth || 320, panel: readSessionPanelRect(), minLeft: 12 });
      el.style.top = pos.top + 'px'; el.style.left = pos.left + 'px'; el.style.right = 'auto';
    }
    function bindToastPlace(t) {
      if (!t || t.onPlace || typeof window === 'undefined') return;
      t.onPlace = () => { if (t.el && t.el.isConnected) placeDexToast(t.el); };
      window.addEventListener('resize', t.onPlace);
    }
    function unbindToastPlace(t) {
      if (!t || !t.onPlace || typeof window === 'undefined') return;
      window.removeEventListener('resize', t.onPlace); t.onPlace = null;
    }
    /** Automatic unlocks: one small corner toast, no backdrop; unlocks while it is showing merge into it. Click opens the dex. */
    function dexToast(e) {
      dexCss(); let t = dex.toast;
      if (!t || !t.el.isConnected) {
        const el = document.createElement('div'); el.className = 'mdx-toast'; el.setAttribute('data-mascot-dex-toast', ''); el.title = '点击查看大肥鱼图鉴';
        t = dex.toast = { el, items: [], timer: 0, born: Date.now() };
        el.onclick = () => { dexOpen(); closeToast(t); };
        document.body.appendChild(el);
        bindToastPlace(t);
      }
      t.items.push(e); const tx = dexToastText(t.items);
      t.el.setAttribute('data-count', String(t.items.length));
      t.el.innerHTML = '<div class="mdx-th">' + t.items.slice(-3).map((x) => '<img alt="" src="' + dexImg(x.lit) + '" srcset="' + dexImg(x.lit) + ' 1x, ' + dexImg(x['lit@2x']) + ' 2x">').join('') + '</div><div><b>' + esc(tx.title) + '</b><span>' + esc(tx.line) + '</span></div>';
      placeDexToast(t.el);
      clearTimeout(t.timer); t.timer = setTimeout(() => closeToast(t), Math.max(800, Math.min(3500, t.born + 8000 - Date.now()))); // merged, but never lingers past ~8s
    }
    function closeToast(t) { if (!t || t.closing) return; t.closing = true; clearTimeout(t.timer); unbindToastPlace(t); if (dex.toast === t) dex.toast = null; t.el.classList.add('mdx-out'); setTimeout(() => t.el.remove(), 300); }
    /** Light a card. Returns true on first unlock (and shows/merges the corner toast unless settings.dexPopup is off). */
    function dexUnlock(id, opts) {
      if (!id || dexLit().has(id)) return false;
      if (!dex.m) { dexLoad().then((m) => { if (m) dexUnlock(id, opts); }); return false; }
      const e = (dex.m.entries || []).find((x) => x.id === id); if (!e) return false;
      dexLit().add(id); dexSave();
      if (!(opts && opts.silent) && store.value.dexPopup !== false && typeof document !== 'undefined') dexToast(e);
      return true;
    }
    async function dexOpen() {
      const m = await dexLoad(); if (!m) return; dexCss();
      const old = document.querySelector('[data-mascot-dex]'); if (old) old.remove();
      const ov = document.createElement('div'); ov.className = 'mdx-grid-ov'; ov.setAttribute('data-mascot-dex', '');
      const draw = () => {
        const lit = dexLit(); const n = m.entries.filter((e) => lit.has(e.id)).length;
        ov.innerHTML = '<div class="mdx-panel"><div class="mdx-head"><b>大肥鱼图鉴</b><span data-dex-count>已点亮 ' + n + ' / ' + m.entries.length + '</span><div class="mdx-bar"><i style="width:' + (100 * n / m.entries.length) + '%"></i></div><span style="flex:1"></span><button type="button" data-dex-close>关闭</button></div><div class="mdx-grid">' +
          m.entries.map((e) => { const on = lit.has(e.id); const k = on ? 'lit' : 'locked'; return '<img data-dex-id="' + e.id + '" class="' + (on ? 'on' : '') + '" src="' + dexImg(e[k]) + '" srcset="' + dexImg(e[k]) + ' 1x, ' + dexImg(e[k + '@2x']) + ' 2x" alt="' + (on ? esc(e.label) : '未解锁') + '" title="' + (on ? esc(e.label + ' · ' + e.trigger) : '？？？') + '">'; }).join('') +
          '</div><div class="mdx-foot">让 Agent 多干几种活来点亮更多格子 · 大肥鱼为社区二创形象的非官方同人（CC BY-NC-SA 4.0）</div></div>';
      };
      draw(); document.body.appendChild(ov);
      ov.addEventListener('click', (ev) => { const t = ev.target; if (t === ov || t.hasAttribute('data-dex-close')) { ov.remove(); return; } const id = t.getAttribute && t.getAttribute('data-dex-id'); if (id && dexLit().has(id)) dexPopup(m.entries.find((x) => x.id === id), true); });
    }
    function dexReset() { dexLit().clear(); dexSave(); }
    if (typeof window !== 'undefined' && typeof fetch === 'function') dexLoad(); // preload so the first unlock() returns true synchronously
    if (typeof window !== 'undefined') window.MascotDex = { unlock: dexUnlock, open: dexOpen, reset: dexReset, isUnlocked: (id) => dexLit().has(id), unlocked: () => [...dexLit()] };
    /** Hook: unlock whenever the shown logical state changes. */
    function useDexUnlock(state) { React.useEffect(() => { if (state && store.value.dex !== false) dexUnlock(state); }, [state]); }

    // ---------------------------------------------------------------- 2.3.0: local action preview (no model, no dex writes)
    const DEMO_SEQUENCE = [
      { state: 'reading', label: '读文件', text: '正在读 文件' },
      { state: 'editing', label: '改代码', text: '正在改 文件' },
      { state: 'test', label: '跑测试', text: '运行 npm test' },
      { state: 'waiting', label: '等审批', text: '正在等你确认' },
      { state: 'allclear', label: '清单全勾', text: '全部搞定 ✓' },
    ];
    /**
     * Local preview player for Settings 「动作试演」. Steps through DEMO_SEQUENCE with timers only.
     * Never calls the model, never writes dex/localStorage. stop() and unmount must cancel timers.
     */
    function createDemoPreview(opts) {
      const o = Object.assign({
        dwellMs: 1100,
        schedule: (fn, ms) => setTimeout(fn, ms),
        cancel: (id) => clearTimeout(id),
        onChange: () => {},
        steps: DEMO_SEQUENCE,
      }, opts || {});
      let timer = null; let index = -1; let running = false;
      const snapshot = () => ({
        running,
        index,
        state: running && index >= 0 && o.steps[index] ? o.steps[index].state : null,
        text: running && index >= 0 && o.steps[index] ? o.steps[index].text : '',
        label: running && index >= 0 && o.steps[index] ? o.steps[index].label : '',
      });
      const emit = () => { try { o.onChange(snapshot()); } catch (_e) { /* ignore */ } };
      function clearTimer() { if (timer != null) { o.cancel(timer); timer = null; } }
      function stop() { clearTimer(); running = false; index = -1; emit(); }
      function tick() {
        timer = null;
        if (!running) return;
        index += 1;
        if (index >= o.steps.length) { stop(); return; }
        emit();
        timer = o.schedule(tick, o.dwellMs);
      }
      function start() { clearTimer(); running = true; index = -1; tick(); }
      return { start, stop, snapshot, isRunning: () => running, pendingTimer: () => timer };
    }

    // ---------------------------------------------------------------- settings section
    function SettingsSection() {
      const s = useSettings();
      const [packs, setPacks] = React.useState([]);
      React.useEffect(() => { fetchPacks().then(setPacks); }, []);
      const manifest = usePackManifest(s.pack);
      const [rulesText, setRulesText] = React.useState(JSON.stringify(s.rules || DEFAULT_RULES, null, 2));
      const [err, setErr] = React.useState('');
      const [demo, setDemo] = React.useState({ running: false, index: -1, state: null, text: '', label: '' });
      const [previewState, setPreviewState] = React.useState('');
      const demoRef = React.useRef(null);
      React.useEffect(() => {
        demoRef.current = createDemoPreview({ onChange: setDemo });
        return () => { if (demoRef.current) demoRef.current.stop(); demoRef.current = null; };
      }, []);
      const row = (label, ctl, key) => h('label', { key, style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '10px 0', borderBottom: '.5px solid var(--dsw-alias-border-l2, #ddd)', fontSize: 14 } }, h('span', null, label), ctl);
      const cb = (k) => h('input', { type: 'checkbox', 'data-setting': k, checked: !!s[k], onChange: (e) => setSettings({ [k]: e.target.checked }) });
      return h('div', { 'data-mascot-settings': '', style: { maxWidth: 640 } },
        h('h2', { style: { fontSize: 18, margin: '0 0 8px' } }, '任务状态角色 / Task Mascot'),
        h('p', { style: { fontSize: 12, opacity: 0.7, margin: '0 0 8px' } }, '角色动画实时跟随 Agent 的每一步（工具调用、思考、审批、出错、完成）。三种展示位置可任意组合；默认对话内卡片在视野里时不再重复显示状态条。'),
        row('对话内卡片 Inline card（当前步骤处）', cb('inline')),
        row('输入框上方状态条 Input dock bar', cb('dock')),
        row('状态条何时显示 Dock bar mode', h('select', { 'data-setting': 'dockMode', value: s.dockMode || 'auto', onChange: (e) => setSettings({ dockMode: e.target.value }) }, [['auto', '自动：对话内卡片看不到时 auto'], ['always', '总是 always']].map(([k, l]) => h('option', { key: k, value: k }, l)))),
        row('悬浮角色 Floating pet', cb('pet')),
        row('角色包 Pack', h('select', { value: s.pack, onChange: (e) => setSettings({ pack: e.target.value }) }, packs.map((p) => h('option', { key: p.id, value: p.id }, p.title || p.id)))),
        row('卡片动画大小 Card size: ' + s.cardSize + 'px', h('input', { type: 'range', min: 48, max: 200, step: 8, value: s.cardSize, onChange: (e) => setSettings({ cardSize: +e.target.value }) })),
        row('每步最短展示 Min dwell: ' + s.dwellMs + 'ms', h('input', { type: 'range', min: 0, max: 2000, step: 100, value: s.dwellMs, onChange: (e) => setSettings({ dwellMs: +e.target.value }) })),
        row('悬浮角色大小 Pet size: ' + s.size + 'px', h('input', { type: 'range', min: 64, max: 480, step: 8, value: s.size, onChange: (e) => setSettings({ size: +e.target.value }) })),
        row('悬浮位置 Pet position', h('select', { value: s.corner, onChange: (e) => setSettings({ corner: e.target.value, pos: null }) }, ['bottom-right', 'bottom-left', 'top-right', 'top-left'].map((c) => h('option', { key: c, value: c }, c)))),
        row('动作 A/B 变体 Pose variants', h('select', { 'data-setting': 'variants', value: s.variants || 'alternate', onChange: (e) => setSettings({ variants: e.target.value }) }, [['alternate', '交替 alternate'], ['random', '随机 random'], ['off', '关闭 off']].map(([k, l]) => h('option', { key: k, value: k }, l)))),
        row('单步多久算"有点久" Slow step: ' + (s.stepSlowSec || 20) + 's', h('input', { type: 'range', min: 5, max: 120, step: 5, value: s.stepSlowSec || 20, onChange: (e) => setSettings({ stepSlowSec: +e.target.value }) })),
        row('一轮多久算"好累" Long loop: ' + (s.loopLongSec || 120) + 's', h('input', { type: 'range', min: 30, max: 900, step: 30, value: s.loopLongSec || 120, onChange: (e) => setSettings({ loopLongSec: +e.target.value }) })),
        row('悬浮状态标签 Pet chip', cb('showChip')),
        row('悬浮角色自动避让按钮/审批框 Pet avoids buttons', cb('avoid')),
        row('提示音（审批/完成/出错）Sound cues', cb('sound')),
        row('显示 Agent 待办清单 Agent checklist（todo_write）', cb('planList')),
        row('勾掉一项时冒气泡 Bubble on check-off', cb('planBubble')),
        row('收尾汇总没做完 / 没跑通的 Wrap-up', cb('planSummary')),
        row('本轮花费 Turn cost', h('select', { 'data-setting': 'costShow', value: s.costShow || 'threshold', onChange: (e) => setSettings({ costShow: e.target.value }) }, [['threshold', '超过阈值才冒泡（回合摘要里总显示）'], ['always', '每轮都报'], ['off', '关闭']].map(([k, l]) => h('option', { key: k, value: k }, l)))),
        row('花费提醒阈值 Cost threshold: ¥' + (typeof s.costThreshold === 'number' ? s.costThreshold : 0.05).toFixed(2), h('input', { type: 'range', 'data-setting': 'costThreshold', min: 0, max: 2, step: 0.01, value: typeof s.costThreshold === 'number' ? s.costThreshold : 0.05, onChange: (e) => setSettings({ costThreshold: +e.target.value }) })),
        h('p', { style: { fontSize: 12, opacity: 0.7, margin: '6px 0' } }, '花费按 DeepSeek 官方单价（' + PRICE_DATE + '）和北京时间峰谷时段，从每次模型调用的 token 用量估算，只是参考；非 DeepSeek 模型只显示 token 数。全在浏览器里算，不联网、不读 API key。'),
        row('图鉴收集 Dex（新动作首次出现时点亮）', cb('dex')),
        row('新解锁提示（角落小卡片）Unlock toast', cb('dexPopup')),
        row('大肥鱼图鉴 Collection', h('button', { type: 'button', 'data-dex-open': '', onClick: () => dexOpen() }, '打开图鉴 Open')),
        row('动作试演 Preview', h('span', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
          h('button', { type: 'button', 'data-demo-preview': demo.running ? 'stop' : 'start', onClick: () => { const p = demoRef.current; if (!p) return; if (p.isRunning()) p.stop(); else p.start(); } }, demo.running ? '停止试演 Stop' : '动作试演 Preview'),
          demo.running ? h('span', { 'data-demo-label': demo.state || '', style: { fontSize: 12, opacity: 0.75 } }, (demo.label || '') + (demo.text ? ' · ' + demo.text : '')) : null)),
        demo.running && demo.state ? h('div', { 'data-demo-stage': demo.state, style: { display: 'flex', gap: 12, alignItems: 'center', padding: '8px 0 4px' } },
          h('div', { style: { width: 72, height: 72, flex: 'none' } }, manifest ? h(Player, { pack: s.pack, manifest, state: displayState({ state: demo.state, seed: demo.index + 1 }, manifest, s.variants), size: 72 }) : null),
          h('div', { style: { fontSize: 13 } },
            h('div', { style: { fontWeight: 600 } }, demo.label),
            h('div', { style: { opacity: 0.75, fontSize: 12 } }, demo.text),
            h('div', { style: { opacity: 0.6, fontSize: 11, marginTop: 4 } }, '仅本页预览，不调用模型，不点亮图鉴'))) : null,
        row('预览单个动作 Preview one state', h('select', { 'data-preview-pick': previewState || '', value: previewState, onChange: (e) => setPreviewState(e.target.value) },
          [h('option', { key: '', value: '' }, '选择一个动作')].concat(Object.keys((manifest && manifest.states) || {}).map((st) => h('option', { key: st, value: st }, (STATE_ZH[st] || st) + ' · ' + st))))),
        previewState && manifest ? h('div', { 'data-preview-stage': previewState, style: { display: 'flex', gap: 12, alignItems: 'center', padding: '8px 0 4px' } },
          h('div', { style: { width: 72, height: 72, flex: 'none' } }, h(Player, { pack: s.pack, manifest, state: resolveState(previewState, manifest), size: 72 })),
          h('div', { style: { fontSize: 13 } },
            h('div', { style: { fontWeight: 600 } }, STATE_ZH[previewState] || previewState),
            h('div', { style: { opacity: 0.6, fontSize: 11, marginTop: 4 } }, '仅本页预览当前角色包里的这一段动画'))) : null,
        row('悬浮不透明度 Pet opacity', h('input', { type: 'range', min: 0.3, max: 1, step: 0.05, value: s.opacity, onChange: (e) => setSettings({ opacity: +e.target.value }) })),
        h('details', { style: { marginTop: 12 } },
          h('summary', { style: { cursor: 'pointer', fontSize: 14 } }, '工具 → 动画映射（高级）Tool → state mapping (advanced)'),
          h('p', { style: { fontSize: 12, opacity: 0.7 } }, '按顺序匹配，第一个命中生效。tool/ext 是正则。可用状态：' + ALL_STATES.join(', ')),
          h('textarea', { value: rulesText, onChange: (e) => setRulesText(e.target.value), spellCheck: false, style: { width: '100%', minHeight: 240, fontFamily: 'ui-monospace, monospace', fontSize: 12 } }),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
            h('button', { type: 'button', onClick: () => { try { const r = JSON.parse(rulesText); if (!Array.isArray(r)) throw new Error('需要数组 / must be an array'); r.forEach((x) => { new RegExp(x.tool || '.*'); if (x.ext) new RegExp(x.ext); }); setSettings({ rules: r }); setErr('已保存 saved'); } catch (e) { setErr(String(e.message || e)); } } }, '保存 Save'),
            h('button', { type: 'button', onClick: () => { setSettings({ rules: null }); setRulesText(JSON.stringify(DEFAULT_RULES, null, 2)); setErr('已恢复默认 reset'); } }, '恢复默认 Reset'),
            h('span', { style: { fontSize: 12 } }, err))));
    }

    // ---------------------------------------------------------------- plugin entry
    const inject = ['slots', 'sessions'];
    function apply(ctx) {
      host.ctx = ctx;
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'dsh-task-mascot', order: 900, label: 'Task Mascot' }, MascotOverlay));
      ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dsh-task-mascot', order: 80, label: () => '任务角色 Mascot' }, SettingsSection));
      ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({ name: 'conversation.input.dock', id: 'dsh-task-mascot', order: 5, inject: (sessionId) => ({ sid: sessionId }) }, SessionSurfaces));
      ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({ name: 'conversation.chat.turnTail', id: 'dsh-task-mascot', order: 50, inject: (sessionId) => ({ sid: sessionId }) }, TurnSummary));
    }
    exports.apply = apply;
    exports.inject = inject;
    exports.__internals = { DEFAULT_RULES, ALL_STATES, compileRules, stateForTool, resolveState, pickVariant, displayState, createMachine, createTracker, actionText, partialArgs, resultBrief, toolPath, shellFailed, turnErrorCode, ptcToolName, ptcCallId, GLOBAL_FALLBACK, STATE_ZH, STATE_ICON, dexUnlock, dexLit, dexLoad, dex, dockShouldShow, dexToastText, dexToastPos, DEFAULT_SETTINGS,
      PRICE_DATE, DEEPSEEK_PRICES, priceFor, isPeakCN, estimateCost, newUsage, addUsage, fmtTokens, fmtCost, costPhrase, normTodos, wrapUp, leftPhrase, failPhrase,
      DEMO_SEQUENCE, createDemoPreview };
    return module.exports;
  },
});
