$BackendUrl = "http://127.0.0.1:5000/api/health"
$AdminUrl = "http://127.0.0.1:5173/admin/login"
$Deadline = (Get-Date).AddSeconds(120)

Write-Host "Waiting for SmartPrinter services..."

while ((Get-Date) -lt $Deadline) {
    try {
        $health = Invoke-RestMethod -Uri $BackendUrl -TimeoutSec 3
        if ($health.database -eq "connected") {
            try {
                Invoke-WebRequest -Uri "http://127.0.0.1:5173/" -TimeoutSec 3 -UseBasicParsing | Out-Null
                Start-Process $AdminUrl
                Write-Host "SmartPrinter is ready: $AdminUrl"
                exit 0
            } catch {
                # Frontend has not finished binding yet.
            }
        }
    } catch {
        # Backend is starting or still reconnecting.
    }
    Start-Sleep -Seconds 2
}

$message = "SmartPrinter did not become ready within 120 seconds. Check the development console for MongoDB/network/DNS or port errors."
Write-Host "ERROR: $message" -ForegroundColor Red
Add-Type -AssemblyName PresentationFramework -ErrorAction SilentlyContinue
if ([System.Windows.MessageBox]) {
    [System.Windows.MessageBox]::Show($message, "SmartPrinter startup failed", "OK", "Error") | Out-Null
}
exit 1
