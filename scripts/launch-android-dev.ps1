# Launch Coursatak Android Emulator + Live Flutter Debug Session with Hot Reload
# Usage: .\scripts\launch-android-dev.ps1

$ErrorActionPreference = 'Stop'

$env:JAVA_HOME = 'D:\dev-tools\jdk\jdk-21.0.13.1+2'
$env:ANDROID_HOME = 'D:\dev-tools\android-sdk'
$env:ANDROID_SDK_ROOT = 'D:\dev-tools\android-sdk'
$env:ANDROID_AVD_HOME = 'D:\dev-tools\avd'
$env:GRADLE_USER_HOME = 'D:\dev-tools\gradle-home'
$env:FLUTTER_SUPPRESS_ANALYTICS = 'true'
$env:PATH = "$env:JAVA_HOME\bin;D:\dev-tools\flutter\bin;$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\emulator;$env:PATH"

Write-Host "Ensuring backend Docker services (postgres, redis, api, web) are running..." -ForegroundColor Cyan
docker compose up -d postgres redis api web

$running = & adb devices | Select-String "emulator-"
if (-not $running) {
    Write-Host "Starting Android Emulator (Coursatak_Pixel_API35)..." -ForegroundColor Cyan
    Start-Process -FilePath "$env:ANDROID_HOME\emulator\emulator.exe" -ArgumentList "-avd", "Coursatak_Pixel_API35", "-no-snapshot-save", "-gpu", "auto"
    & adb wait-for-device
    do {
        Start-Sleep -Seconds 2
        $boot = (& adb shell getprop sys.boot_completed 2>$null)
    } while ($boot -ne '1')
}

$deviceId = (& adb devices | Select-String "emulator-" | Select-Object -First 1).ToString().Split("`t")[0]
Write-Host "Launching Coursatak Flutter app in debug mode on $deviceId (press 'r' for Hot Reload, 'R' for Hot Restart)..." -ForegroundColor Green

Set-Location "$PSScriptRoot\..\apps\mobile"
& flutter --no-version-check run -d $deviceId `
    --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1 `
    --dart-define=DEV_ATTESTATION_TOKEN=mock_strong_play_integrity
