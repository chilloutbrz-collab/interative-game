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

  if ($json.scenes) {
    # Schema 1.0.0 (scenes array)
    $sceneIds = @($json.scenes | ForEach-Object { $_.id })

    if ($json.assets) {
      if ($json.assets.images) {
        foreach ($imgProp in $json.assets.images.PSObject.Properties) {
          $diskPath = Join-Path "public" ($imgProp.Value.TrimStart("/"))
          if (-not (Test-Path $diskPath)) {
            Write-Error "Imagem ausente para key '$($imgProp.Name)': $diskPath"
          }
        }
      }
      if ($json.assets.audio) {
        foreach ($audProp in $json.assets.audio.PSObject.Properties) {
          $diskPath = Join-Path "public" ($audProp.Value.TrimStart("/"))
          if (-not (Test-Path $diskPath)) {
            Write-Warning "Audio ausente (fallback sera usado) para key '$($audProp.Name)': $diskPath"
          }
        }
      }
    }

    foreach ($sc in $json.scenes) {
      if ($sc.next_scene_id -and ($sceneIds -notcontains $sc.next_scene_id)) {
        Write-Error "Cena '$($sc.id)' aponta para next_scene_id inexistente: '$($sc.next_scene_id)'"
      }
      if ($sc.image_key -and (-not $json.assets.images.($sc.image_key))) {
        Write-Error "Cena '$($sc.id)' referencia image_key inexistente: '$($sc.image_key)'"
      }
      if ($sc.audio_key -and (-not $json.assets.audio.($sc.audio_key))) {
        Write-Error "Cena '$($sc.id)' referencia audio_key inexistente: '$($sc.audio_key)'"
      }
      if ($sc.hotspots) {
        foreach ($hs in $sc.hotspots) {
          if ($hs.x_pct -lt 0 -or $hs.x_pct -gt 100 -or $hs.y_pct -lt 0 -or $hs.y_pct -gt 100) {
            Write-Error "Hotspot '$($hs.id)' fora dos limites 0..100 em '$($sc.id)'"
          }
        }
      }
      if ($sc.options) {
        foreach ($opt in $sc.options) {
          if ($opt.ending_id -and (-not $json.endings.($opt.ending_id))) {
            Write-Error "Opcao '$($opt.id)' em '$($sc.id)' aponta para ending_id inexistente: '$($opt.ending_id)'"
          }
        }
      }
      if ($sc.timeout_option -and $sc.timeout_option.ending_id -and (-not $json.endings.($sc.timeout_option.ending_id))) {
        Write-Error "timeout_option em '$($sc.id)' aponta para ending_id inexistente: '$($sc.timeout_option.ending_id)'"
      }
    }

    if ($json.endings) {
      foreach ($ep in $json.endings.PSObject.Properties) {
        $ending = $ep.Value
        if ($ending.image_key -and (-not $json.assets.images.($ending.image_key))) {
          Write-Error "Ending '$($ep.Name)' referencia image_key inexistente: '$($ending.image_key)'"
        }
      }
    }
  }
  elseif ($json.nodes) {
    # Schema 1.0 legado (nodes map)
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
}

if (Get-Command node -ErrorAction SilentlyContinue) {
  $jsFiles = @(
    "api/chat.js",
    "src/main.js",
    "src/engine/audio.js",
    "src/engine/sensors.js",
    "src/engine/state.js",
    "src/screens/renderer.js",
    "public/sw.js",
    "scripts/regression-tests.mjs"
  )
  foreach ($jf in $jsFiles) {
    node --check $jf
    if ($LASTEXITCODE -ne 0) {
      Write-Error "Erro de sintaxe JS em: $jf"
    }
  }

  node scripts/regression-tests.mjs
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Falha nos testes anti-regressao."
  }
}

Write-Host "Todos os checks passaram com sucesso!" -ForegroundColor Green
