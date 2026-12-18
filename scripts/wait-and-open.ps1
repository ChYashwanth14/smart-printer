$BackendUrl = "http://localhost:5000/api/health"
$AdminUrl = "http://localhost:5173/admin/login"
$Deadline = (Get-Date).AddSeconds(120)

Write-Host "Waiting for the backend database and frontend..."

$elapsed = 0
while ((Get-Date) -lt $Deadline) {
    try {
        $health = Invoke-RestMethod -Uri $BackendUrl -TimeoutSec 3
        if ($health.database -eq "connected") {
            try {
                Invoke-WebRequest -Uri "http://localhost:5173/" -TimeoutSec 3 -UseBasicParsing | Out-Null
                Start-Process $AdminUrl
                Write-Host "SmartPrinter is ready: $AdminUrl"
                exit 0
            } catch {
                Write-Host "Backend connected; waiting for the frontend on http://localhost:5173..."
            }
        }
    } catch {
        Write-Host "Waiting for the backend database connection..."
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
