param([ValidatePattern('^([01][0-9]|2[0-3]):[0-5][0-9]$')][string]$Wake, [string]$Executable)
$ErrorActionPreference = 'Stop'
$local = [DateTimeOffset]::ParseExact("$Wake +04:00", 'HH:mm zzz', [Globalization.CultureInfo]::InvariantCulture).LocalDateTime
$trigger = New-ScheduledTaskTrigger -Daily -At $local
$settings = New-ScheduledTaskSettingsSet -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
$action = New-ScheduledTaskAction -Execute $Executable
$user = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-ScheduledTaskPrincipal -UserId $user.Name -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName "AltaKiosk-Wake-$($user.User.Value)" -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force
