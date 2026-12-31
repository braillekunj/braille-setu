@echo off
rem Braille Setu Emboss. One file. Run it once: it finds the embosser, starts itself, and
rem stays out of the way. Everything it needs it writes to %LOCALAPPDATA%\BrailleSetu.
setlocal
set "SELF=%~f0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "$n=([char]35)+([char]58)+([char]58)+([char]80)+([char]83)+([char]49); $p=[IO.File]::ReadAllText($env:SELF); $i=$p.IndexOf($n); if($i -lt 0){exit 1}; Invoke-Expression $p.Substring($i+6)"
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
	if (-not $printer) { return 'No printer is chosen.' }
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

# ---------------------------------------------------------------- the bridge the page talks to
function Write-Reply($stream, [int]$code, [string]$reason, [string]$body) {
	$bytes = [Text.Encoding]::UTF8.GetBytes($body)
	$head = "HTTP/1.1 $code $reason`r`n" +
		"Content-Type: application/json; charset=utf-8`r`n" +
		"Content-Length: $($bytes.Length)`r`n" +
		"Access-Control-Allow-Origin: $AllowedOrigin`r`n" +
		"Vary: Origin`r`n" +
		"Access-Control-Allow-Methods: POST, OPTIONS`r`n" +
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
		if ($req.Method -ne 'POST') { Write-Reply $req.Stream 405 'Method Not Allowed' '{"ok":false,"error":"method"}'; return }
		$target = $req.Target
		$query = ''
		$q = $target.IndexOf('?')
		if ($q -ge 0) { $query = $target.Substring($q + 1); $target = $target.Substring(0, $q) }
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
			if ($address) { $one = Send-Wifi $req.Body $address $name }
			else { $one = Send-Bytes $req.Body $printer $name }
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

# ---------------------------------------------------------------- the one window, once
# First run only, and only when the file itself was opened: it says what it found and what it
# will do. There is nothing to choose. With no printer it asks for the address, because that is
# the one thing it cannot find by itself. Closing the window is the end of setup.
function Show-FirstRun([string]$printer, [string]$address) {
	try {
		Add-Type -AssemblyName System.Windows.Forms
		Add-Type -AssemblyName System.Drawing
	} catch { return $address }
	$form = New-Object System.Windows.Forms.Form
	$form.Text = 'Braille Setu Emboss'
	$form.Width = 640
	$form.Height = 260
	$form.StartPosition = 'CenterScreen'
	$form.TopMost = $true
	$form.AccessibleName = 'Braille Setu Emboss setup'
	$form.Font = New-Object System.Drawing.Font('Segoe UI', 11)

	$head = New-Object System.Windows.Forms.Label
	$head.Left = 18; $head.Top = 18; $head.Width = 590; $head.Height = 58
	$head.AccessibleName = 'What was found'
	$form.Controls.Add($head)

	$box = $null
	if ($printer) {
		$head.Text = 'The embosser printer on this computer is "' + $printer + '". Braille Setu Emboss will print to it.'
	} else {
		$head.Text = 'No braille printer was found on this computer, so type the embosser address to print over Wi-Fi.'
		$label = New-Object System.Windows.Forms.Label
		$label.Text = 'Embosser address (IP)'
		$label.Left = 18; $label.Top = 82; $label.Width = 590
		$form.Controls.Add($label)
		$box = New-Object System.Windows.Forms.TextBox
		$box.Left = 18; $box.Top = 108; $box.Width = 590
		$box.Text = $address
		$box.AccessibleName = 'Embosser address (IP)'
		$form.Controls.Add($box)
	}

	$what = New-Object System.Windows.Forms.Label
	$what.Left = 18; $what.Top = 146; $what.Width = 590; $what.Height = 40
	if ($printer) { $what.Text = 'It starts now, keeps running in the background, and starts by itself with Windows. Close this window when you are done.' }
	else { $what.Text = 'It will print over Wi-Fi to that address, keep running in the background, and start by itself with Windows. Close this window when you are done.' }
	$what.AccessibleName = 'What happens next'
	$form.Controls.Add($what)

	$form.Add_Shown({ if ($box) { $box.Focus() } else { $form.ActiveControl = $what } })
	$form.Add_FormClosing({ if ($box) { $script:SetupAddress = $box.Text.Trim() } })
	[void]$form.ShowDialog()
	if ($box) { return $script:SetupAddress }
	return $address
}

# ---------------------------------------------------------------- set up once, then keep running
$here = [IO.Path]::GetFullPath($Self)
$mine = [IO.Path]::GetFullPath((Join-Path $Home2 'Braille Setu Emboss.cmd'))
$text = [IO.File]::ReadAllText($here)
$mark = $text.IndexOf('#::PS1')
if ($mark -ge 0) { [IO.File]::WriteAllText($Script, $text.Substring($mark + 6)) }
if ($here -ne $mine) {
	try { Copy-Item -LiteralPath $here -Destination $mine -Force } catch { }
}
# start with Windows, with nothing for him to tick: the same file, run again, which finds the
# bridge already up and says so instead of opening a second one
try {
	$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
	if (-not (Test-Path $run)) { New-Item -Path $run -Force | Out-Null }
	$cmdline = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $Script + '"'
	Set-ItemProperty -Path $run -Name 'BrailleSetuEmboss' -Value $cmdline
	Write-Log ('start with Windows: ' + $cmdline)
} catch { Write-Log ('could not set start with Windows: ' + $_.Exception.Message) }

$printer = Find-Printer
if ($printer) { try { [IO.File]::WriteAllText($PrinterFile, $printer) } catch { } }
$savedAddr = ''
try { if (Test-Path -LiteralPath $AddrFile) { $savedAddr = (Get-Content -LiteralPath $AddrFile -Raw).Trim() } } catch { }
# the window is for the person who opened this file, once, and only while there is nothing to
# work with yet. Started by Windows at login there is no window at all.
if ($Self -and -not $printer -and -not $savedAddr) {
	$typed = Show-FirstRun $printer $savedAddr
	if ($typed) { $savedAddr = $typed; try { [IO.File]::WriteAllText($AddrFile, $savedAddr) } catch { } }
}

try {
	$listener = New-Object System.Net.Sockets.TcpListener ([System.Net.IPAddress]::Loopback), $Port
	$listener.Start()
} catch {
	Say 'Braille Setu Emboss is already running.'
	exit 0
}
Write-Log ('started: printer "' + $printer + '", address "' + $savedAddr + '", listening on 127.0.0.1:' + $Port + $Path)
if ($printer) { Say ('Braille Setu Emboss is running. It will print to ' + $printer + '.') }
elseif ($savedAddr) { Say ('Braille Setu Emboss is running. It will print to the embosser at ' + $savedAddr + '.') }
else { Say 'Braille Setu Emboss is running. Type the embosser address on the page, in Settings, and print.' }
while ($true) { Serve-One $listener $printer }
