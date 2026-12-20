# Klever Browser · Agent CLI & MCP Bridge (`v2.3.0`)

Локальный мост `src/Network/AgentBridge.cs` работает **строго на `127.0.0.1`** со случайным bearer-токеном сессии, который сохраняется в `%LOCALAPPDATA%\Klever\Profile\agent.json` (или `Profile\agent.json` в portable-режиме).

## Команды `tools/klever-cli.py`

```bash
python tools/klever-cli.py --agent-status
python tools/klever-cli.py --agent-list-tabs
python tools/klever-cli.py --agent-open "https://github.com/zlUnO/klever-browser"
python tools/klever-cli.py --agent-eval-dom-read
python tools/klever-cli.py --agent-click "button.primary"
python tools/klever-cli.py --agent-type "input[name='q']" "klever"
python tools/klever-cli.py --agent-screenshot
```

## Интеграция по MCP (Codex / Claude Code / Antigravity)

```json
{
  "mcpServers": {
    "klever-browser": {
      "command": "python",
      "args": ["tools/klever-cli.py", "--agent-mcp-stdio"]
    }
  }
}
```

Все команды возвращают чистый JSON. Доступ из внешней сети невозможен (`IPAddress.IsLoopback` + `FixedTimeEquals` проверка токена).
