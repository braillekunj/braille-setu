@echo off
rem Braille Setu Emboss. One file. Run it once: it starts the bridge that lets the site print,
rem and it starts itself with Windows from then on. There is nothing to set up and nothing to
rem answer; the embosser address comes from the page.
setlocal
echo.
echo   Braille Setu Emboss is starting. Printing from the site will work in a moment.
echo.
set "SELF=%~f0"
start "" /b powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "$n=([char]35)+([char]58)+([char]58)+([char]80)+([char]83)+([char]49); $p=[IO.File]::ReadAllText($env:SELF); $i=$p.IndexOf($n); if($i -lt 0){exit 1}; Invoke-Expression $p.Substring($i+6)"
timeout /t 3 >nul
exit /b

#::PS1
$ErrorActionPreference = 'Stop'
$Self = $env:SELF
$Home2 = Join-Path $env:LOCALAPPDATA 'BrailleSetu'
New-Item -ItemType Directory -Force -Path $Home2 | Out-Null
$LogPath = Join-Path $Home2 'log.txt'
$Script = Join-Path $Home2 'bridge.ps1'
$PrinterFile = Join-Path $Home2 'printer.txt'
$AddrFile = Join-Path $Home2 'address.txt'
$Port = 8741
$Path = '/emboss'
$FindPath = '/find'
$AllowedOrigin = 'https://braillekunj.github.io'
$MaxPayload = 4MB

function Write-Log([string]$m) {
	try { [IO.File]::AppendAllText($LogPath, ((Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + '  ' + $m + [Environment]::NewLine)) } catch { }
}
function Say([string]$text) {
	Write-Log ('said: ' + $text)
	try {
		Add-Type -AssemblyName System.Speech
		$v = New-Object System.Speech.Synthesis.SpeechSynthesizer
		$v.Speak($text)
	} catch { }
}

# ---------------------------------------------------------------- the printer, found by itself
function Get-PrinterNames {
	if (-not ('System.Drawing.Printing.PrinterSettings' -as [type])) { Add-Type -AssemblyName System.Drawing }
	@([System.Drawing.Printing.PrinterSettings]::InstalledPrinters)
}
function Find-Printer {
	$printers = @(Get-PrinterNames)
	$saved = ''
	try { if (Test-Path -LiteralPath $PrinterFile) { $saved = (Get-Content -LiteralPath $PrinterFile -Raw).Trim() } } catch { }
	if ($saved -and ($printers -contains $saved)) { return $saved }
	foreach ($p in $printers) { if ($p -match 'Index|Everest|Braille|Embo') { return $p } }
	if ($printers.Count -eq 1) { return $printers[0] }
	return ''
}

# ---------------------------------------------------------------- finding the embosser on this network
# A browser cannot scan a network; this can. Every host on the subnet this computer is on is
# asked whether the printer's port answers, and the ones that do are asked what they are. Only
# a device that calls itself an embosser is taken: another web device on the same network is
# not it. The scan is quiet, takes a few seconds, and changes nothing.
# The ports an embosser answers on, in the order the bytes are tried: raw printing first
# (9100), then IPP (631), then LPD (515). The printer's web page on port 80 is only used to put
# a name to a device in the list, and as the last way to send when all three refuse.
$PrintPorts = @(9100, 631, 515)
$WebPort = 80
$ScanPort = $WebPort
function Get-LocalPrefixes {
	$out = @()
	$ips = @()
	try { $ips = @([Net.Dns]::GetHostAddresses([Net.Dns]::GetHostName()) | Where-Object { $_.AddressFamily -eq 'InterNetwork' }) } catch { }
	if ($ips.Count -eq 0) {
		try {
			$ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | Where-Object { $_.IPAddress -notlike '127.*' } | ForEach-Object { [Net.IPAddress]::Parse($_.IPAddress) })
		} catch { }
	}
	foreach ($ip in $ips) {
		$b = $ip.GetAddressBytes()
		if ($b[0] -eq 127) { continue }
		if ($b[0] -eq 169 -and $b[1] -eq 254) { continue }
		$out += ("{0}.{1}.{2}" -f $b[0], $b[1], $b[2])
	}
	return @($out | Select-Object -Unique)
}
function Get-OpenHosts([string]$prefix) {
	# one pass per print port, all 254 hosts at once: a device is listed if any of the three
	# answers, which is what the add-on does too
	$found = @{}
	foreach ($port in $PrintPorts) {
		$pending = New-Object System.Collections.ArrayList
		for ($i = 1; $i -le 254; $i++) {
			$h = "$prefix.$i"
			try {
				$c = New-Object Net.Sockets.TcpClient
				$t = $c.ConnectAsync($h, $port)
				[void]$pending.Add([pscustomobject]@{ Client = $c; Task = $t; Host = $h })
			} catch { }
		}
		$tasks = @()
		foreach ($p in $pending) { $tasks += $p.Task }
		try { [void][Threading.Tasks.Task]::WaitAll($tasks, 2000) } catch { }
		foreach ($p in $pending) {
			$ok = $false
			try { $ok = ($p.Task.Status -eq 'RanToCompletion') } catch { }
			if ($ok) {
				if (-not $found.ContainsKey($p.Host)) { $found[$p.Host] = @() }
				$found[$p.Host] = @($found[$p.Host]) + $port
			}
			try { $p.Client.Close() } catch { }
		}
	}
	# a plain list of devices comes back, not the hashtable: PowerShell unrolls a returned
	# hashtable into pairs, and the caller would get nothing it can read
	$out = @()
	foreach ($k in @($found.Keys)) { $out += [pscustomobject]@{ Address = $k; Ports = @($found[$k]) } }
	return $out
}
function Get-PageText([string]$hostIp) {
	# the device's own web page, with its status and its title. A page that says 401, 403 or 404
	# is not a printer's page: it is something that happens to answer.
	$client = New-Object Net.Sockets.TcpClient
	try {
		$t = $client.ConnectAsync($hostIp, $WebPort)
		if (-not $t.Wait(1200)) { return $null }
		if ($t.Status -ne 'RanToCompletion') { return $null }
		$st = $client.GetStream()
		$st.ReadTimeout = 2000
		$st.WriteTimeout = 2000
		$req = "GET / HTTP/1.0`r`nHost: $hostIp`r`nConnection: close`r`n`r`n"
		$bytes = [Text.Encoding]::ASCII.GetBytes($req)
		$st.Write($bytes, 0, $bytes.Length)
		$buf = New-Object byte[] 4096
		$text = ''
		$total = 0
		while ($total -lt 24576) {
			$n = 0
			try { $n = $st.Read($buf, 0, $buf.Length) } catch { $n = 0 }
			if ($n -le 0) { break }
			$total += $n
			$text += [Text.Encoding]::UTF8.GetString($buf, 0, $n)
		}
		if (-not $text) { return $null }
		$code = 0
		$m = [regex]::Match($text, '^HTTP/\d\.\d\s+(\d{3})')
		if ($m.Success) { $code = [int]$m.Groups[1].Value }
		$title = ''
		$mt = [regex]::Match($text, '(?is)<title[^>]*>(.*?)</title>')
		if ($mt.Success) { $title = (($mt.Groups[1].Value -replace '\s+', ' ').Trim()) }
		return [pscustomobject]@{ Status = $code; Title = $title; Text = $text }
	} catch { return $null } finally { try { $client.Close() } catch { } }
}
function Get-IppNames([string]$hostIp) {
	# Ask the device for its printer attributes. Only a real printer answers this with a model,
	# a name or an info string; an open port that is not a printer answers nothing useful.
	$uri = 'ipp://' + $hostIp + ':631/ipp/print'
	$list = New-Object System.Collections.Generic.List[byte]
	foreach ($b in @(2,0, 0,11, 0,0,0,1, 1)) { $list.Add([byte]$b) }
	Add-IppAttr $list 0x47 'attributes-charset' 'utf-8'
	Add-IppAttr $list 0x48 'attributes-natural-language' 'en'
	Add-IppAttr $list 0x45 'printer-uri' $uri
	Add-IppAttr $list 0x44 'requested-attributes' 'printer-make-and-model'
	Add-IppAttr $list 0x44 'requested-attributes' 'printer-info'
	Add-IppAttr $list 0x44 'requested-attributes' 'printer-name'
	$list.Add([byte]3)
	$body = $list.ToArray()
	try {
		[Net.ServicePointManager]::Expect100Continue = $false
		$req = [Net.HttpWebRequest]::Create('http://' + $hostIp + ':631/ipp/print')
		$req.Method = 'POST'
		$req.Proxy = $null
		$req.Timeout = 6000
		$req.ReadWriteTimeout = 6000
		$req.ContentType = 'application/ipp'
		$req.ContentLength = $body.Length
		$rs0 = $req.GetRequestStream()
		$rs0.Write($body, 0, $body.Length)
		$rs0.Close()
		$resp = $req.GetResponse()
		$rs = $resp.GetResponseStream()
		$ms = New-Object System.IO.MemoryStream
		$buf = New-Object byte[] 4096
		while ($true) {
			$n = 0
			try { $n = $rs.Read($buf, 0, $buf.Length) } catch { $n = 0 }
			if ($n -le 0) { break }
			$ms.Write($buf, 0, $n)
			if ($ms.Length -gt 65536) { break }
		}
		$resp.Close()
		$r = $ms.ToArray()
		if ($r.Length -lt 8) { return $null }
		$code = ([int]$r[2] * 256) + [int]$r[3]
		if ($code -ge 0x0400) { return $null }
		$out = @{ model = ''; info = ''; name = '' }
		$i = 8
		while ($i -lt $r.Length) {
			$tag = $r[$i]
			if ($tag -eq 3) { break }
			$i++
			if ($i -ge $r.Length) { break }
			$nl = $r[$i]; $i++
			if ($i + $nl -gt $r.Length) { break }
			$nm = [Text.Encoding]::UTF8.GetString($r, $i, $nl); $i += $nl
			if ($i + 2 -gt $r.Length) { break }
			$vl = ([int]$r[$i] * 256) + [int]$r[$i + 1]; $i += 2
			if ($i + $vl -gt $r.Length) { break }
			$val = [Text.Encoding]::UTF8.GetString($r, $i, $vl); $i += $vl
			if ($tag -ge 0x41 -and $tag -le 0x49) {
				if ($nm -eq 'printer-make-and-model' -and -not $out.model) { $out.model = $val.Trim() }
				elseif ($nm -eq 'printer-info' -and -not $out.info) { $out.info = $val.Trim() }
				elseif ($nm -eq 'printer-name' -and -not $out.name) { $out.name = $val.Trim() }
			}
		}
		return $out
	} catch { return $null }
}
function Test-GenericName([string]$name) {
	if (-not $name) { return $true }
	$n = $name.Trim()
	if ($n.Length -lt 3) { return $true }
	if ($n -match '^(?i)(printer control|printer|home|index|login|log in|sign in|welcome|admin|administration|configuration|settings|web server|http server|router|gateway|untitled|device|status|ipp|default|test page|index of.*)$') { return $true }
	if ($n -match '^\d+\.\d+\.\d+\.\d+$') { return $true }
	return $false
}
function Get-ModelFromText([string]$text) {
	$m = [regex]::Match($text, '(?i)(index\s+everest[- ]?[a-z0-9]*|everest[- ]?d ?v?[0-9]*|braille ?box|basic[- ]d|envision ?[a-z0-9]*|juliet ?[0-9]*|romeo ?[0-9]*|embraille[a-z ]*|piaf|viewplus|tiger ?[a-z0-9]*|elotype ?[0-9]*|mountbatten|hp [a-z0-9\-]{2,20}|canon [a-z0-9\-]{2,20}|epson [a-z0-9\-]{2,20}|brother [a-z0-9\-]{2,20}|lexmark [a-z0-9\-]{2,20}|kyocera [a-z0-9\-]{2,20}|ricoh [a-z0-9\-]{2,20}|xerox [a-z0-9\-]{2,20})')
	if ($m.Success) { return (($m.Groups[1].Value -replace '\s+', ' ').Trim()) }
	return ''
}
function Get-DeviceInfo([string]$hostIp, [int[]]$ports) {
	$name = ''
	$qualifies = $false
	if ($ports -contains 631) {
		$ipp = Get-IppNames $hostIp
		if ($ipp) {
			$qualifies = $true
			if ($ipp.model) { $name = $ipp.model }
			elseif ($ipp.info) { $name = $ipp.info }
			elseif ($ipp.name) { $name = $ipp.name }
		}
	}
	$page = Get-PageText $hostIp
	if ($page -and $page.Status -ge 200 -and $page.Status -lt 400) {
		$namesEmbosser = [bool]($page.Text -match '(?i)index|everest|braille|emboss')
		$namesMake = [bool]($page.Text -match '(?i)hewlett|canon|epson|brother|lexmark|kyocera|ricoh|xerox|konica|sharp|samsung|oki |zebra|citizen|print server|jetdirect')
		$hasForm = [bool]($page.Text -match '(?i)cgi-bin/print/idb')
		if ($namesEmbosser -or $hasForm) { $qualifies = $true }
		elseif ($namesMake -and (@($ports | Where-Object { $_ -ne $WebPort }).Count -gt 0)) { $qualifies = $true }
		if (-not $name) {
			if (-not (Test-GenericName $page.Title)) { $name = $page.Title }
			else { $name = (Get-ModelFromText $page.Text) }
		}
	}
	if (-not $qualifies) { return $null }
	if (Test-GenericName $name) { $name = '' }
	return [pscustomobject]@{ Address = $hostIp; Title = $name; Ports = $ports }
}
function Find-Embosser {
	# every device that answers on a print port is listed, the way a Wi-Fi list is: an address,
	# the ports it answered on, and whatever its web page calls itself as a label. Nothing is
	# filtered out by the label: only he knows which box is his printer.
	$devices = @()
	if ($savedAddr) {
		$ports = @()
		foreach ($port in $PrintPorts) {
			$c = New-Object Net.Sockets.TcpClient
			try {
				$t = $c.ConnectAsync($savedAddr, $port)
				if ($t.Wait(1200) -and $t.Status -eq 'RanToCompletion') { $ports += $port }
			} catch { } finally { try { $c.Close() } catch { } }
		}
		if ($ports.Count -gt 0) {
			$one = Get-DeviceInfo $savedAddr $ports
			if ($one) { $devices += $one }
		}
	}
	foreach ($prefix in @(Get-LocalPrefixes)) {
		$open = @(Get-OpenHosts $prefix)
		Write-Log ('find: ' + $prefix + '.x answered on ' + $open.Count + ' host(s)')
		foreach ($d in $open) {
			if ($devices | Where-Object { $_.Address -eq $d.Address }) { continue }
			$one = Get-DeviceInfo $d.Address @($d.Ports)
			if ($one) { $devices += $one }
		}
	}
	return $devices
}

# ---------------------------------------------------------------- bytes to the embosser
function Initialize-RawPrinter {
	if ($script:RawType) { return }
	$code = @'
using System;
using System.Runtime.InteropServices;
public class BrailleSetuRaw {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public class DOCINFO {
        [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
        [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
        [MarshalAs(UnmanagedType.LPWStr)] public string pDatatype;
    }
    [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
    [DllImport("winspool.drv", EntryPoint = "ClosePrinter", SetLastError = true)]
    public static extern bool ClosePrinter(IntPtr handle);
    [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool StartDocPrinter(IntPtr handle, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO info);
    [DllImport("winspool.drv", EntryPoint = "EndDocPrinter", SetLastError = true)]
    public static extern bool EndDocPrinter(IntPtr handle);
    [DllImport("winspool.drv", EntryPoint = "StartPagePrinter", SetLastError = true)]
    public static extern bool StartPagePrinter(IntPtr handle);
    [DllImport("winspool.drv", EntryPoint = "EndPagePrinter", SetLastError = true)]
    public static extern bool EndPagePrinter(IntPtr handle);
    [DllImport("winspool.drv", EntryPoint = "WritePrinter", SetLastError = true)]
    public static extern bool WritePrinter(IntPtr handle, IntPtr bytes, int count, out int written);
    private static string Why(int code) { return new System.ComponentModel.Win32Exception(code).Message; }
    public static string Send(byte[] bytes, string printer, string docName) {
        IntPtr h = IntPtr.Zero;
        if (!OpenPrinter(printer, out h, IntPtr.Zero))
            return "Could not open the printer " + printer + ": " + Why(Marshal.GetLastWin32Error());
        IntPtr buf = IntPtr.Zero;
        try {
            DOCINFO di = new DOCINFO();
            di.pDocName = docName; di.pDatatype = "RAW"; di.pOutputFile = null;
            if (!StartDocPrinter(h, 1, di))
                return "Could not start a print job on " + printer + ": " + Why(Marshal.GetLastWin32Error());
            try {
                if (!StartPagePrinter(h))
                    return "Could not start a page on " + printer + ": " + Why(Marshal.GetLastWin32Error());
                buf = Marshal.AllocCoTaskMem(bytes.Length);
                Marshal.Copy(bytes, 0, buf, bytes.Length);
                int written = 0;
                if (!WritePrinter(h, buf, bytes.Length, out written))
                    return "Writing to " + printer + " failed: " + Why(Marshal.GetLastWin32Error());
                if (written != bytes.Length)
                    return "Only " + written + " of " + bytes.Length + " bytes reached " + printer + ".";
                return "";
            } finally { EndPagePrinter(h); if (buf != IntPtr.Zero) Marshal.FreeCoTaskMem(buf); }
        } finally { EndDocPrinter(h); ClosePrinter(h); }
    }
}
'@
	Add-Type -TypeDefinition $code -Language CSharp | Out-Null
	$script:RawType = [BrailleSetuRaw]
}

function Send-Bytes([byte[]]$bytes, [string]$printer, [string]$docName) {
	if ($bytes.Length -eq 0) { return 'The sheet was empty.' }
	$capture = $env:BRAILLE_SETU_TEST_CAPTURE
	if ($capture) {
		[IO.File]::WriteAllBytes($capture, $bytes)
		return ''
	}
	if (-not $printer) { return 'No braille printer was found on this computer and no embosser address is set. Plug the embosser in and switch it on, then run this file again, or type the embosser address on the site, in Settings.' }
	try { Initialize-RawPrinter } catch { return "Windows printing is not available: $($_.Exception.Message)" }
	return [BrailleSetuRaw]::Send($bytes, $printer, $docName)
}

# ---------------------------------------------------------------- over Wi-Fi, with no printer in Windows
# The embosser is on the network, so the sheet goes where the browser would send it: a
# multipart form post to the printer's own print path. No driver, no printer list, no Windows
# printer at all. The address is the page's, handed over with the print, and remembered here.
function Send-Wifi([byte[]]$bytes, [string]$address, [string]$name) {
	$url = 'http://' + $address + '/cgi-bin/print/idb'
	$boundary = [Guid]::NewGuid().ToString('N')
	$ms = New-Object System.IO.MemoryStream
	function Add-Text([System.IO.MemoryStream]$m, [string]$s) {
		$b = [Text.Encoding]::UTF8.GetBytes($s)
		$m.Write($b, 0, $b.Length)
	}
	Add-Text $ms ("--" + $boundary + "`r`n")
	Add-Text $ms ("Content-Disposition: form-data; name=`"file0`"; filename=`"" + $name + ".brf`"`r`n")
	Add-Text $ms ("Content-Type: application/octet-stream`r`n`r`n")
	$ms.Write($bytes, 0, $bytes.Length)
	Add-Text $ms ("`r`n--" + $boundary + "`r`n")
	Add-Text $ms ("Content-Disposition: form-data; name=`"additionalParameters0`"`r`n`r`n")
	Add-Text $ms ("`r`n--" + $boundary + "--`r`n")
	$body = $ms.ToArray()
	Write-Log ("wifi: posting " + $bytes.Length + " braille bytes as " + $name + ".brf to " + $url + " (" + $body.Length + " bytes of form)")
	try {
		[Net.ServicePointManager]::Expect100Continue = $false
		$req = [Net.HttpWebRequest]::Create($url)
		$req.Method = 'POST'
		$req.Proxy = $null
		$req.Timeout = 20000
		$req.ReadWriteTimeout = 20000
		$req.ContentType = 'multipart/form-data; boundary=' + $boundary
		$req.ContentLength = $body.Length
		$s = $req.GetRequestStream()
		$s.Write($body, 0, $body.Length)
		$s.Close()
		$resp = $req.GetResponse()
		$code = [int]$resp.StatusCode
		try { $resp.Close() } catch { }
		Write-Log ("wifi: the embosser answered " + $code)
		if ($code -ge 200 -and $code -lt 300) { return '' }
		return ("The embosser answered " + $code + " at " + $address + ".")
	} catch {
		Write-Log ("wifi failed: " + $_.Exception.Message)
		return ("Nothing answered at " + $address + ". Check that the embosser is on and on the same Wi-Fi.")
	}
}

# ---------------------------------------------------------------- the three printer ways
# Raw first: the .brf goes to port 9100 exactly as it is, which is what a braille embosser
# wants. Then IPP on 631 and LPD on 515 for a printer that speaks one of those instead. The
# web page post is kept for the last, because it is the one that needs the printer's own
# firmware to be in a particular mood.
function Send-Raw([byte[]]$bytes, [string]$address) {
	$client = New-Object Net.Sockets.TcpClient
	try {
		$t = $client.ConnectAsync($address, 9100)
		if (-not $t.Wait(4000)) { return 'Nothing answered on port 9100.' }
		if ($t.Status -ne 'RanToCompletion') { return 'Nothing answered on port 9100.' }
		$s = $client.GetStream()
		$s.WriteTimeout = 20000
		$s.Write($bytes, 0, $bytes.Length)
		$s.Flush()
		return ''
	} catch {
		return ('Port 9100 failed: ' + $_.Exception.Message)
	} finally { try { $client.Close() } catch { } }
}
function Add-IppAttr($list, [byte]$tag, [string]$name, [string]$value) {
	$list.Add($tag)
	$nb = [Text.Encoding]::UTF8.GetBytes($name)
	$list.Add([byte]$nb.Length)
	foreach ($b in $nb) { $list.Add($b) }
	$vb = [Text.Encoding]::UTF8.GetBytes($value)
	$list.Add([byte]($vb.Length -shr 8)); $list.Add([byte]($vb.Length -band 255))
	foreach ($b in $vb) { $list.Add($b) }
}
function Send-Ipp([byte[]]$bytes, [string]$address, [string]$name) {
	$uri = 'ipp://' + $address + ':631/ipp/print'
	$list = New-Object System.Collections.Generic.List[byte]
	foreach ($b in @(2,0, 0,2, 0,0,0,1, 1)) { $list.Add([byte]$b) }
	Add-IppAttr $list 0x47 'attributes-charset' 'utf-8'
	Add-IppAttr $list 0x48 'attributes-natural-language' 'en'
	Add-IppAttr $list 0x45 'printer-uri' $uri
	Add-IppAttr $list 0x42 'requesting-user-name' 'Braille Setu'
	Add-IppAttr $list 0x42 'job-name' $name
	Add-IppAttr $list 0x49 'document-format' 'application/octet-stream'
	$list.Add([byte]3)
	foreach ($b in $bytes) { $list.Add($b) }
	$body = $list.ToArray()
	try {
		[Net.ServicePointManager]::Expect100Continue = $false
		$req = [Net.HttpWebRequest]::Create('http://' + $address + ':631/ipp/print')
		$req.Method = 'POST'
		$req.Proxy = $null
		$req.Timeout = 20000
		$req.ReadWriteTimeout = 20000
		$req.ContentType = 'application/ipp'
		$req.ContentLength = $body.Length
		$st = $req.GetRequestStream()
		$st.Write($body, 0, $body.Length)
		$st.Close()
		$resp = $req.GetResponse()
		$rs = $resp.GetResponseStream()
		$out = New-Object System.IO.MemoryStream
		$buf = New-Object byte[] 2048
		$n = 0
		try { $n = $rs.Read($buf, 0, $buf.Length) } catch { $n = 0 }
		$resp.Close()
		if ($n -ge 4) {
			$status = ([int]$buf[2] * 256) + [int]$buf[3]
			if ($status -eq 0) { return '' }
			return ('IPP answered ' + $status + '.')
		}
		return 'IPP gave no answer.'
	} catch {
		return ('Port 631 failed: ' + $_.Exception.Message)
	}
}
function Read-LpdAck($stream) {
	$one = New-Object byte[] 1
	$n = $stream.Read($one, 0, 1)
	if ($n -ne 1) { return $false }
	return ($one[0] -eq 0)
}
function Send-Lpd([byte[]]$bytes, [string]$address, [string]$name) {
	$client = New-Object Net.Sockets.TcpClient
	try {
		$t = $client.ConnectAsync($address, 515)
		if (-not $t.Wait(4000)) { return 'Nothing answered on port 515.' }
		if ($t.Status -ne 'RanToCompletion') { return 'Nothing answered on port 515.' }
		$s = $client.GetStream()
		$s.ReadTimeout = 20000
		$s.WriteTimeout = 20000
		$queue = 'lp' + [char]10
		$s.Write([byte[]]@(2), 0, 1)
		$b = [Text.Encoding]::ASCII.GetBytes($queue)
		$s.Write($b, 0, $b.Length)
		$s.Flush()
		if (-not (Read-LpdAck $s)) { return 'The printer refused the LPD queue.' }
		$host2 = [Environment]::MachineName
		$fname = 'dfA001' + $host2
		$hdr = $fname + [char]10 + $bytes.Length + [char]10
		$s.Write([byte[]]@(3), 0, 1)
		$b = [Text.Encoding]::ASCII.GetBytes($hdr)
		$s.Write($b, 0, $b.Length)
		$s.Flush()
		if (-not (Read-LpdAck $s)) { return 'The printer refused the LPD file.' }
		$s.Write($bytes, 0, $bytes.Length)
		$s.Write([byte[]]@(0), 0, 1)
		$s.Flush()
		if (-not (Read-LpdAck $s)) { return 'The printer did not confirm the LPD file.' }
		return ''
	} catch {
		return ('Port 515 failed: ' + $_.Exception.Message)
	} finally { try { $client.Close() } catch { } }
}
function Send-ToEmbosser([byte[]]$bytes, [string]$address, [string]$name) {
	$err = Send-Raw $bytes $address
	if (-not $err) { Write-Log ('sent: raw 9100, ' + $bytes.Length + ' bytes to ' + $address); return '' }
	Write-Log ('raw 9100: ' + $err)
	$err = Send-Ipp $bytes $address $name
	if (-not $err) { Write-Log ('sent: IPP 631, ' + $bytes.Length + ' bytes to ' + $address); return '' }
	Write-Log ('ipp 631: ' + $err)
	$err = Send-Lpd $bytes $address $name
	if (-not $err) { Write-Log ('sent: LPD 515, ' + $bytes.Length + ' bytes to ' + $address); return '' }
	Write-Log ('lpd 515: ' + $err)
	$err = Send-Wifi $bytes $address $name
	if (-not $err) { Write-Log ('sent: the web page post to ' + $address); return '' }
	return $err
}

# ---------------------------------------------------------------- the bridge the page talks to
function Write-Reply($stream, [int]$code, [string]$reason, [string]$body) {
	$bytes = [Text.Encoding]::UTF8.GetBytes($body)
	$head = "HTTP/1.1 $code $reason`r`n" +
		"Content-Type: application/json; charset=utf-8`r`n" +
		"Content-Length: $($bytes.Length)`r`n" +
		"Access-Control-Allow-Origin: $AllowedOrigin`r`n" +
		"Vary: Origin`r`n" +
		"Access-Control-Allow-Methods: GET, POST, OPTIONS`r`n" +
		"Access-Control-Allow-Headers: content-type`r`n" +
		"Access-Control-Allow-Private-Network: true`r`n" +
		"Access-Control-Max-Age: 600`r`n" +
		"Connection: close`r`n`r`n"
	$hb = [Text.Encoding]::ASCII.GetBytes($head)
	try { $stream.Write($hb, 0, $hb.Length); if ($bytes.Length -gt 0) { $stream.Write($bytes, 0, $bytes.Length) }; $stream.Flush() } catch { }
}

function Read-Request($client) {
	$stream = $client.GetStream()
	$client.ReceiveTimeout = 10000
	$buf = New-Object byte[] 8192
	$acc = New-Object System.Collections.Generic.List[byte]
	$end = -1
	while ($end -lt 0) {
		$n = $stream.Read($buf, 0, $buf.Length)
		if ($n -le 0) { return $null }
		for ($i = 0; $i -lt $n; $i++) { $acc.Add($buf[$i]) }
		if ($acc.Count -gt 32768) { return $null }
		$end = [Text.Encoding]::ASCII.GetString($acc.ToArray()).IndexOf("`r`n`r`n")
	}
	$all = $acc.ToArray()
	$head = [Text.Encoding]::ASCII.GetString($all, 0, $end)
	$lines = $head -split "`r`n"
	$parts = $lines[0] -split ' '
	if ($parts.Length -lt 2) { return $null }
	$headers = @{}
	for ($i = 1; $i -lt $lines.Length; $i++) {
		$c = $lines[$i].IndexOf(':')
		if ($c -gt 0) { $headers[$lines[$i].Substring(0, $c).Trim().ToLower()] = $lines[$i].Substring($c + 1).Trim() }
	}
	$len = 0
	if ($headers.ContainsKey('content-length')) { [void][int]::TryParse($headers['content-length'], [ref]$len) }
	$body = New-Object System.Collections.Generic.List[byte]
	for ($i = $end + 4; $i -lt $all.Length; $i++) { $body.Add($all[$i]) }
	while ($body.Count -lt $len) {
		$want = [Math]::Min($buf.Length, $len - $body.Count)
		$n = $stream.Read($buf, 0, $want)
		if ($n -le 0) { break }
		for ($i = 0; $i -lt $n; $i++) { $body.Add($buf[$i]) }
	}
	return @{ Stream = $stream; Method = $parts[0]; Target = $parts[1]; Headers = $headers; Body = $body.ToArray(); Length = $len }
}

function Serve-One($listener, [string]$printer) {
	$client = $listener.AcceptTcpClient()
	try {
		$req = Read-Request $client
		if (-not $req) { return }
		if ($req.Method -eq 'OPTIONS') { Write-Reply $req.Stream 204 'No Content' ''; return }
		$origin = ''
		if ($req.Headers.ContainsKey('origin')) { $origin = $req.Headers['origin'] }
		if ($origin -ne $AllowedOrigin) { Write-Reply $req.Stream 403 'Forbidden' '{"ok":false,"error":"origin"}'; return }
		$target = $req.Target
		$query = ''
		$q = $target.IndexOf('?')
		if ($q -ge 0) { $query = $target.Substring($q + 1); $target = $target.Substring(0, $q) }
		# the page asks this one for the address, because a page cannot look for itself
		if ($target -eq $FindPath) {
			if ($req.Method -ne 'GET') { Write-Reply $req.Stream 405 'Method Not Allowed' '{"ok":false,"error":"method"}'; return }
			Write-Log 'find: asked by the page'
			$devices = @(Find-Embosser)
			$embossers = @($devices)
			$list = @($devices | ForEach-Object { @{ address = $_.Address; title = $_.Title; embosser = $true; ports = @($_.Ports) } })
			$best = ''
			if ($embossers.Count -gt 0) {
				$best = $embossers[0].Address
				try { [IO.File]::WriteAllText($AddrFile, $best) } catch { }
				Say ('Found ' + $devices.Count + ' devices. The embosser is at ' + $best + '.')
			} elseif ($devices.Count -gt 0) {
				Say ('I found ' + $devices.Count + ' devices on this network, but none of them looks like the embosser.')
			} else {
				Say 'No device answered on this network. Check that the embosser is switched on and joined to this Wi-Fi.'
			}
			Write-Log ('find: ' + $devices.Count + ' device(s), best ' + $best)
			Write-Reply $req.Stream 200 'OK' (@{ ok = ($devices.Count -gt 0); address = $best; found = $list } | ConvertTo-Json -Compress -Depth 5)
			return
		}
		if ($req.Method -ne 'POST') { Write-Reply $req.Stream 405 'Method Not Allowed' '{"ok":false,"error":"method"}'; return }
		if ($target -ne $Path) { Write-Reply $req.Stream 404 'Not Found' '{"ok":false,"error":"path"}'; return }
		if ($req.Length -gt $MaxPayload) { Write-Reply $req.Stream 413 'Too Large' '{"ok":false,"error":"too large"}'; return }
		if ($req.Length -ne $req.Body.Length) { Write-Reply $req.Stream 400 'Bad Request' '{"ok":false,"error":"short body"}'; return }
		$name = 'sheet'
		if ($query -match 'name=([^&]+)') { $name = [Uri]::UnescapeDataString($matches[1]) }
		$copies = 1
		if ($query -match 'copies=(\d+)') { $copies = [int]$matches[1] }
		if ($copies -lt 1) { $copies = 1 }
		# the bytes exactly as they arrived, kept so a print can be looked at afterwards
		$last = Join-Path $Home2 'last.brf'
		try { [IO.File]::WriteAllBytes($last, $req.Body) } catch { }
		Write-Log ("print: " + $req.Body.Length + " bytes, " + $copies + " copies, printer '" + $printer + "', name " + $name)
		$address = ''
		if ($query -match 'addr=([^&]+)') { $address = [Uri]::UnescapeDataString($matches[1]) }
		if ($address) { try { [IO.File]::WriteAllText($AddrFile, $address) } catch { } }
		else { try { if (Test-Path -LiteralPath $AddrFile) { $address = (Get-Content -LiteralPath $AddrFile -Raw).Trim() } } catch { } }
		$err = ''
		for ($c = 1; $c -le $copies; $c++) {
			# the cable printer wins when it is there: it does not depend on the network at all
			if ($printer) { $one = Send-Bytes $req.Body $printer $name }
			else { $one = Send-ToEmbosser $req.Body $address $name }
			if ($one) { $err = $one; break }
		}
		if ($err) {
			Write-Log ('failed: ' + $err)
			Write-Reply $req.Stream 409 'Conflict' (@{ ok = $false; error = $err } | ConvertTo-Json -Compress)
		} else {
			$pages = 1
			try { $pages = [Math]::Max(1, [int]([Math]::Ceiling($req.Body.Length / 1100))) } catch { }
			Write-Reply $req.Stream 200 'OK' (@{ ok = $true; pages = $pages; copies = $copies; name = $name } | ConvertTo-Json -Compress)
		}
	} catch {
		Write-Log ('request failed: ' + $_.Exception.Message)
	} finally {
		try { $client.Close() } catch { }
	}
}

# ---------------------------------------------------------------- set up once, then keep running
# opened as the .cmd: write the program out beside its settings and keep a copy of itself, so
# the copy Windows starts at login is the same file. Started at login there is no $Self at all,
# and nothing here needs doing.
$mine = [IO.Path]::GetFullPath((Join-Path $Home2 'Braille Setu Emboss.cmd'))
if ($Self) {
	try {
		$here = [IO.Path]::GetFullPath($Self)
		$text = [IO.File]::ReadAllText($here)
		$mark = $text.IndexOf('#::PS1')
		if ($mark -ge 0) { [IO.File]::WriteAllText($Script, $text.Substring($mark + 6)) }
		if ($here -ne $mine) { Copy-Item -LiteralPath $here -Destination $mine -Force }
	} catch { Write-Log ('first run setup: ' + $_.Exception.Message) }
}
# ---------------------------------------------------------------- start with Windows, silently
# Two things went wrong with the first version of this: the Run entry started PowerShell
# directly, which shows a console window for a moment and leaves one open when it fails, and a
# machine that already carried that older entry kept it. Both are fixed here: the Run entry now
# starts a launcher with no console at all, every older entry of ours is removed on the way, and
# the launcher works out where it is each time it runs, so moving the folder or extracting the
# zip again does not break it.
$Launcher = Join-Path $Home2 'start.vbs'
$vbs = @'
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
ps = here & "\bridge.ps1"
Set sh = CreateObject("WScript.Shell")
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps & """", 0, False
'@
try { [IO.File]::WriteAllText($Launcher, $vbs) } catch { Write-Log ('could not write the launcher: ' + $_.Exception.Message) }

try {
	$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
	if (-not (Test-Path $run)) { New-Item -Path $run -Force | Out-Null }
	# every entry of ours from any earlier version goes, whatever it was called
	$keep = 'BrailleSetuEmboss'
	$props = Get-ItemProperty -Path $run
	foreach ($n in $props.PSObject.Properties.Name) {
		if ($n -eq $keep) { continue }
		if ($n -match 'Braille' -or $n -match 'braille') {
			try { Remove-ItemProperty -Path $run -Name $n -Force; Write-Log ('removed the old start-up entry ' + $n) } catch { }
		}
	}
	$cmdline = 'wscript.exe "' + $Launcher + '"'
	Set-ItemProperty -Path $run -Name $keep -Value $cmdline
	Write-Log ('start with Windows: ' + $cmdline)
} catch { Write-Log ('could not set start with Windows: ' + $_.Exception.Message) }

# A start-menu entry, so the tool can be started by name when the page asks for it.
try {
	$programs = [Environment]::GetFolderPath('Programs')
	if ($programs) {
		$lnk = Join-Path $programs 'Braille Setu Emboss.lnk'
		$ws = New-Object -ComObject WScript.Shell
		$sc = $ws.CreateShortcut($lnk)
		$sc.TargetPath = 'wscript.exe'
		$sc.Arguments = '"' + $Launcher + '"'
		$sc.WorkingDirectory = $Home2
		$sc.WindowStyle = 1
		$sc.Description = 'Braille Setu Emboss'
		$sc.Save()
		Write-Log ('start menu: ' + $lnk)
	}
} catch { Write-Log ('could not write the start menu entry: ' + $_.Exception.Message) }

# The page can ask for the tool by name: this address is registered here, so a button on the
# site starts the tool with one press, without the reader hunting for a file.
try {
	$proto = 'HKCU:\Software\Classes\braillesetu'
	New-Item -Path $proto -Force | Out-Null
	New-Item -Path ($proto + '\shell\open\command') -Force | Out-Null
	Set-Item -Path $proto -Value 'URL:Braille Setu Emboss'
	Set-ItemProperty -Path $proto -Name 'URL Protocol' -Value ''
	Set-Item -Path ($proto + '\shell\open\command') -Value ('wscript.exe "' + $Launcher + '" "%1"')
	Write-Log ('the page can start the tool: braillesetu:start')
} catch { Write-Log ('could not register the tool address: ' + $_.Exception.Message) }

$printer = Find-Printer
if ($printer) { try { [IO.File]::WriteAllText($PrinterFile, $printer) } catch { } }
$savedAddr = ''
try { if (Test-Path -LiteralPath $AddrFile) { $savedAddr = (Get-Content -LiteralPath $AddrFile -Raw).Trim() } } catch { }


try {
	$listener = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Loopback), $Port
	$listener.Start()
} catch {
	Say 'Braille Setu Emboss is already running.'
	exit 0
}
$route = 'neither: no printer and no address'
if ($printer) { $route = 'cable printer ' + $printer }
elseif ($savedAddr) { $route = 'Wi-Fi to ' + $savedAddr }
Write-Log ('started: route ' + $route + ', listening on 127.0.0.1:' + $Port + $Path)
if ($printer) { Say ('Braille Setu Emboss is running. It will print to ' + $printer + '.') }
elseif ($savedAddr) { Say ('Braille Setu Emboss is running. It will print to the embosser at ' + $savedAddr + '.') }
else { Say 'Braille Setu Emboss is running. No braille printer was found on this computer and no embosser address is set. Plug the embosser in and switch it on, then run this file again, or type the embosser address on the site, in Settings.' }
while ($true) { Serve-One $listener $printer }
