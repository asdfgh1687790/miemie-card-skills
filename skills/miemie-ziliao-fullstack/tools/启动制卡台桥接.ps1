param(
  [string]$Exe = '',
  [ValidateRange(1024, 65535)][int]$Port = 9322,
  [string]$UserData = (Join-Path $env:LOCALAPPDATA 'miemie-ziliao-bridge')
)
$ErrorActionPreference = 'Stop'
$endpoint = 'http://127.0.0.1:' + $Port
try {
  $pages = Invoke-RestMethod -Uri ($endpoint + '/json/list') -TimeoutSec 2
  $targets = @($pages | Where-Object { $_.type -eq 'page' -and ($_.url -like 'app://miemie*' -or $_.title -match '咩咩制卡台') })
  if ($targets.Count -ne 1) { throw '该端口不是唯一制卡台页面，请换端口。' }
  [pscustomobject]@{ ready = $true; reused = $true; endpoint = $endpoint } | ConvertTo-Json
  exit 0
} catch {
  if ($_.Exception.Message -match '该端口') { throw }
}
if (-not $Exe) { throw '请通过 -Exe 参数指定本机 咩咩制卡台.exe 的完整路径，例如：-Exe "C:\Program Files\meemee-kaku\咩咩制卡台.exe"' }
$resolvedExe = (Resolve-Path -LiteralPath $Exe).Path
if ([IO.Path]::GetFileName($resolvedExe) -ne '咩咩制卡台.exe') { throw '请选择咩咩制卡台.exe，未启动其他程序。' }
$dataPath = [IO.Path]::GetFullPath($UserData)
if ($dataPath -eq [IO.Path]::GetFullPath((Join-Path $env:APPDATA 'meemee-kaku'))) { throw '请选择独立桥接数据目录，避免两个实例共用正常工程。' }
New-Item -ItemType Directory -Path $dataPath -Force | Out-Null
$start = [Diagnostics.ProcessStartInfo]::new($resolvedExe)
$start.UseShellExecute = $false
$start.Environment.Remove('ELECTRON_RUN_AS_NODE') | Out-Null
$start.ArgumentList.Add('--remote-debugging-port=' + $Port)
$start.ArgumentList.Add('--remote-debugging-address=127.0.0.1')
$start.ArgumentList.Add('--user-data-dir=' + $dataPath)
$process = [Diagnostics.Process]::Start($start)
for ($attempt = 0; $attempt -lt 50; $attempt++) {
  try {
    $pages = Invoke-RestMethod -Uri ($endpoint + '/json/list') -TimeoutSec 1
    if (@($pages | Where-Object { $_.type -eq 'page' -and $_.url -like 'app://miemie*' }).Count -eq 1) {
      [pscustomobject]@{ ready = $true; reused = $false; endpoint = $endpoint; processId = $process.Id; userData = $dataPath; apiSetup = '在这个专用窗口设置一次接口；不会读取或复制普通窗口的密钥。' } | ConvertTo-Json
      exit 0
    }
  } catch {}
  Start-Sleep -Milliseconds 200
}
throw ('专用窗口可能已启动但调试接口尚未就绪；先检查端口 ' + $Port + '，不要重复启动。本次进程ID: ' + $process.Id)
