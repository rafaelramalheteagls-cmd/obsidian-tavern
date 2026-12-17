# Disposable guest only. Transmit as command text via wsb exec, never dot-source.
$ErrorActionPreference = 'Stop'
if (-not [Security.Principal.WindowsIdentity]::GetCurrent().IsSystem -or
    (Get-CimInstance Win32_ComputerSystem).Model -ne 'Virtual Machine' -or
    !(Test-Path C:\D2\model) -or @(Get-NetAdapter | Where-Object Status -eq Up).Count) { exit 2 }
auditpol.exe /set /subcategory:'{0CCE9226-69AE-11D9-BED3-505054503030}' /success:enable /failure:enable
if ($LASTEXITCODE) { exit 3 }
$result = 0
$shift = 0
foreach ($phase in 'observe','deny') {
    if ($phase -eq 'deny') {
        New-NetFirewallRule -DisplayName D2 -Direction Outbound -Action Block -Profile Any -Program (Get-Process -Id $PID).Path -Protocol Any
    }
    foreach ($ip in '127.0.0.1','::1') {
        foreach ($protocol in 'Tcp','Udp') {
            $address = [ipaddress]$ip
            $type = if ($protocol -eq 'Tcp') { 'Stream' } else { 'Dgram' }
            $listener = [Net.Sockets.Socket]::new($address.AddressFamily,$type,$protocol)
            $client = [Net.Sockets.Socket]::new($address.AddressFamily,$type,$protocol)
            try {
                $listener.Bind([Net.IPEndPoint]::new($address,0))
                if ($type -eq 'Stream') { $listener.Listen(1) }
                $port = $listener.LocalEndPoint.Port
                $start = Get-Date
                $bits = 0
                try {
                    $op = $client.BeginConnect($listener.LocalEndPoint,$null,$null)
                    if ($op.AsyncWaitHandle.WaitOne(1000)) {
                        $client.EndConnect($op)
                        if ($type -eq 'Dgram') { $client.Send([byte[]]@(42)) }
                    }
                } catch [Net.Sockets.SocketException] {
                    if ($_.Exception.NativeErrorCode -eq 10013) { $bits = 8 }
                }
                if ($listener.Poll(500000,'SelectRead')) {
                    if ($type -eq 'Stream') { $listener.Accept().Dispose() }
                    else { $listener.Receive([byte[]]::new(1)) }
                    $bits += 1
                }
                Start-Sleep -Milliseconds 400
                $filter = @{LogName='Security'; Id=5156,5157; StartTime=$start}
                foreach ($event in (Get-WinEvent -FilterHashtable $filter -ErrorAction SilentlyContinue)) {
                    $fields = @{}
                    foreach ($field in ([xml]$event.ToXml()).Event.EventData.Data) { $fields[$field.Name] = $field.InnerText }
                    if ($fields.ProcessID -eq ([string]$PID) -and $fields.DestPort -eq ([string]$port) -and
                        $fields.DestAddress -eq $ip -and $fields.Direction -eq '%%14593' -and
                        $fields.Protocol -eq ([string][int]$client.ProtocolType)) {
                        $bits = $bits -bor $(if ($event.Id -eq 5156) { 2 } else { 4 })
                    }
                }
                $start.ToUniversalTime().ToString('o') | Add-Content C:\D2\times2
                $result = $result -bor ($bits -shl $shift)
                $shift += 4
            } finally {
                $client.Dispose()
                $listener.Dispose()
            }
        }
    }
}
exit $result
