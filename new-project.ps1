param([Parameter(Mandatory=$true)][string]$Slug, [string]$Title = $Slug)
$dir = Join-Path ".\assets\projects" $Slug
New-Item -ItemType Directory -Path $dir -Force | Out-Null
Write-Host "Created $dir — drop cover.jpg inside it and add a 'log' entry to data\projects.json."