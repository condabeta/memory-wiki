# Smoke-test the running stack on Windows: ingest two transcripts, then ls/cat/grep.
# Usage:  ./scripts/demo.ps1   (defaults to http://localhost:3000)
param(
  [string]$BaseUrl = "http://localhost:3000"
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $PSScriptRoot

function Post-Transcript($file) {
  $body = Get-Content -Raw -Path $file
  Invoke-RestMethod -Method Post -Uri "$BaseUrl/transcripts" -ContentType "application/json" -Body $body
}

Write-Host "== Ingesting Apollo kickoff =="
$res = Post-Transcript "$here/examples/transcript-apollo.json"
$id = $res.id
Write-Host "transcript id: $id"

Write-Host "== Ingesting Apollo follow-up =="
Post-Transcript "$here/examples/transcript-apollo-followup.json" | Out-Null

Write-Host "== Waiting for background processing =="
Start-Sleep -Seconds 4

Write-Host "== GET /transcripts/$id =="
Invoke-RestMethod -Uri "$BaseUrl/transcripts/$id" | ConvertTo-Json -Depth 6

Write-Host "== ls / =="
Invoke-RestMethod -Uri "$BaseUrl/memories/ls" | ConvertTo-Json -Depth 6
Write-Host "== ls /projects =="
Invoke-RestMethod -Uri "$BaseUrl/memories/ls?path=projects" | ConvertTo-Json -Depth 6
Write-Host "== grep deadline =="
Invoke-RestMethod -Uri "$BaseUrl/memories/grep?pattern=deadline&i=true" | ConvertTo-Json -Depth 6
