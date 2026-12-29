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

if (Test-Path "public/index.html") {
  Write-Error "Conflito detectado: public/index.html nao deve coexistir com src/index.html"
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

    if ($node.character_id -and -not $json.characters.($node.character_id)) {
      Write-Error "No '$nodeId' referencia character_id inexistente: '$($node.character_id)'"
    }
    if ($node.ending_id -and -not $json.endings.($node.ending_id)) {
      Write-Error "No '$nodeId' referencia ending_id inexistente: '$($node.ending_id)'"
    }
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

if (Get-Command node -ErrorAction SilentlyContinue) {
  $jsFiles = @(
    "api/chat.js",
    "src/main.js",
    "src/engine/audio.js",
    "src/engine/sensors.js",
    "src/engine/state.js",
    "src/screens/renderer.js",
    "public/sw.js"
  )
  foreach ($jf in $jsFiles) {
    node --check $jf
    if ($LASTEXITCODE -ne 0) {
      Write-Error "Erro de sintaxe JS em: $jf"
    }
  }
}

Write-Host "Todos os checks passaram com sucesso!" -ForegroundColor Green
