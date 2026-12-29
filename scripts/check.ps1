$ErrorActionPreference = "Stop"
Write-Host "=== ECOS Anti-Regression Check ===" -ForegroundColor Cyan

$required = @(
  "vercel.json",
  "AGENTS.md",
  "docs/STORY_SCHEMA.md",
  "public/manifest.json",
  "public/sw.js",
  "src/index.html",
  "src/main.js",
  "api/chat.js"
)

foreach ($f in $required) {
  if (-not (Test-Path $f)) {
    Write-Error "Arquivo obrigatorio ausente: $f"
  }
}

$storyFiles = Get-ChildItem -Path "stories" -Filter "*.json"
if ($storyFiles.Count -eq 0) {
  Write-Error "Nenhum arquivo de historia encontrado em stories/"
}

foreach ($sf in $storyFiles) {
  Write-Host "Validando $($sf.Name)..."
  $json = Get-Content $sf.FullName -Raw | ConvertFrom-Json

  if (-not $json.nodes.($json.entry_node)) {
    Write-Error "entry_node '$($json.entry_node)' nao existe em $($sf.Name)"
  }

  foreach ($prop in $json.nodes.PSObject.Properties) {
    $nodeId = $prop.Name
    $node = $prop.Value

    if ($node.next_node -and -not $json.nodes.($node.next_node)) {
      Write-Error "No '$nodeId' aponta para next_node inexistente: '$($node.next_node)'"
    }
    if ($node.options) {
      foreach ($opt in $node.options) {
        if (-not $json.nodes.($opt.next_node)) {
          Write-Error "Opcao '$($opt.id)' no no '$nodeId' aponta para next_node inexistente: '$($opt.next_node)'"
        }
      }
    }
    if ($node.on_timeout -and -not $json.nodes.($node.on_timeout.next_node)) {
      Write-Error "on_timeout no no '$nodeId' aponta para next_node inexistente: '$($node.on_timeout.next_node)'"
    }
    if ($node.clues) {
      foreach ($c in $node.clues) {
        if ($c.x_pct -lt 0 -or $c.x_pct -gt 100 -or $c.y_pct -lt 0 -or $c.y_pct -gt 100) {
          Write-Error "Pista '$($c.id)' fora dos limites 0..100 em '$nodeId'"
        }
      }
    }
  }
}

Write-Host "Todos os checks passaram com sucesso!" -ForegroundColor Green
