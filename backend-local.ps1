param(
  [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$RootDir = $PSScriptRoot
$FrontendDir = Join-Path $RootDir "frontend"
$DataDir = Join-Path $RootDir "data"
$DbFile = Join-Path $DataDir "servicepilot-local.json"

if (-not (Test-Path $DataDir)) {
  New-Item -ItemType Directory -Path $DataDir | Out-Null
}

function Load-Db {
  if (Test-Path $DbFile) {
    $raw = Get-Content $DbFile -Raw -Encoding UTF8
    if ($raw) {
      $obj = $raw | ConvertFrom-Json
      return @{
        nextUserId = [int]$obj.nextUserId
        nextBookingId = [int]$obj.nextBookingId
        users = @($obj.users)
        bookings = @($obj.bookings)
        contacts = @($obj.contacts)
      }
    }
  }
  return @{
    nextUserId = 1
    nextBookingId = 1
    users = @()
    bookings = @()
    contacts = @()
  }
}

function Save-Db($db) {
  $json = $db | ConvertTo-Json -Depth 10
  [System.IO.File]::WriteAllText($DbFile, $json, [System.Text.Encoding]::UTF8)
}

function Hash-Password([string]$password) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $bytes = [System.Text.Encoding]::UTF8.GetBytes("sp_salt_" + $password)
  $hash = $sha.ComputeHash($bytes)
  return [System.Convert]::ToBase64String($hash)
}

function Clean-User($u) {
  return [ordered]@{
    id = [int]$u.id
    name = $u.name
    email = $u.email
    phone = $u.phone
    avatar = $u.avatar
    role = $u.role
  }
}

function Send-Json($res, [int]$statusCode, $payload) {
  $res.StatusCode = $statusCode
  $res.ContentType = "application/json; charset=utf-8"
  if ($null -eq $payload -and $statusCode -eq 204) {
    $res.Close()
    return
  }
  $text = $payload | ConvertTo-Json -Depth 10
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($text)
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
  $res.Close()
}

function Read-JsonBody($req) {
  $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
  $raw = $reader.ReadToEnd()
  if ([string]::IsNullOrWhiteSpace($raw)) { return @{} }
  return ($raw | ConvertFrom-Json)
}

$db = Load-Db
$sessions = @{}

# Optional admin provisioning from env
$adminEmail = ($env:SERVICEPILOT_ADMIN_EMAIL + "").Trim().ToLower()
$adminPassword = ($env:SERVICEPILOT_ADMIN_PASSWORD + "")
if ($adminEmail -and $adminPassword) {
  $existingAdmin = $db.users | Where-Object { $_.email -eq $adminEmail } | Select-Object -First 1
  if ($existingAdmin) {
    $existingAdmin.passwordHash = Hash-Password $adminPassword
    $existingAdmin.role = "ADMIN"
  } else {
    $newAdmin = [pscustomobject]@{
      id = $db.nextUserId++
      name = "ServicePilot Admin"
      email = $adminEmail
      passwordHash = Hash-Password $adminPassword
      phone = $null
      avatar = $null
      role = "ADMIN"
      createdAt = (Get-Date).ToString("o")
    }
    $db.users += $newAdmin
  }
  Save-Db $db
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()

Write-Host "ServicePilot AI (Windows Local Server) running at http://localhost:$Port"

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $req = $context.Request
    $res = $context.Response

    $origin = $req.Headers["Origin"]
    if ($origin) {
      $res.Headers.Add("Access-Control-Allow-Origin", $origin)
      $res.Headers.Add("Access-Control-Allow-Credentials", "true")
      $res.Headers.Add("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS")
      $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type")
    }

    if ($req.HttpMethod -eq "OPTIONS") {
      $res.StatusCode = 204
      $res.Close()
      continue
    }

    $path = $req.Url.AbsolutePath
    $method = $req.HttpMethod
    $cookie = $req.Cookies["SERVICEPILOT_SESSION"]
    $sessionUser = $null
    if ($cookie -and $sessions.ContainsKey($cookie.Value)) {
      $uid = $sessions[$cookie.Value]
      $sessionUser = $db.users | Where-Object { [int]$_.id -eq [int]$uid } | Select-Object -First 1
    }

    try {
      if ($path -eq "/api/health" -and $method -eq "GET") {
        Send-Json $res 200 @{ status = "ok"; backend = "windows-powershell-local" }
        continue
      }

      if ($path -eq "/api/services" -and $method -eq "GET") {
        $rs = [char]0x20B9
        $catalog = @(
          @{ name = "Electrical"; icon = [char]0x26A1; price = "${rs}299"; basePrice = 299; rating = 4.9; description = "Switches, wiring, fans, MCB panels and lighting repairs." },
          @{ name = "Plumbing"; icon = [char]::ConvertFromUtf32(0x1F527); price = "${rs}249"; basePrice = 249; rating = 4.8; description = "Leaks, taps, pipes, drainage and bathroom fittings." },
          @{ name = "Home Cleaning"; icon = [char]::ConvertFromUtf32(0x1F9F9); price = "${rs}499"; basePrice = 499; rating = 4.9; description = "Deep cleaning for kitchens, bathrooms, sofas and homes." },
          @{ name = "AC Repair"; icon = [char]0x2744; price = "${rs}399"; basePrice = 399; rating = 4.9; description = "Servicing, filter cleaning, gas check and cooling problems." },
          @{ name = "Painting"; icon = [char]::ConvertFromUtf32(0x1F3A8); price = "${rs}499"; basePrice = 499; rating = 4.8; description = "Interior painting, waterproofing, touch-ups and wall care." },
          @{ name = "Appliance Repair"; icon = [char]::ConvertFromUtf32(0x1F6E0); price = "${rs}349"; basePrice = 349; rating = 4.8; description = "Repair support for refrigerators, washing machines & microwaves." }
        )
        Send-Json $res 200 $catalog
        continue
      }

      if ($path -eq "/api/auth/signup" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $name = ($body.name + "").Trim()
        $email = ($body.email + "").Trim().ToLower()
        $password = ($body.password + "")
        if (-not $name -or -not $email -or $password.Length -lt 6) {
          Send-Json $res 400 @{ message = "Name, valid email and 6+ char password are required." }
          continue
        }
        if ($db.users | Where-Object { $_.email -eq $email }) {
          Send-Json $res 409 @{ message = "An account with this email already exists." }
          continue
        }
        $user = [pscustomobject]@{
          id = $db.nextUserId++
          name = $name
          email = $email
          passwordHash = Hash-Password $password
          phone = $null
          avatar = $null
          role = "USER"
          createdAt = (Get-Date).ToString("o")
        }
        $db.users += $user
        Save-Db $db
        $sid = [Guid]::NewGuid().ToString("N")
        $sessions[$sid] = $user.id
        $res.SetCookie((New-Object System.Net.Cookie("SERVICEPILOT_SESSION", $sid, "/")))
        Send-Json $res 201 (Clean-User $user)
        continue
      }

      if ($path -eq "/api/auth/login" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $email = ($body.email + "").Trim().ToLower()
        $password = ($body.password + "")
        $user = $db.users | Where-Object { $_.email -eq $email } | Select-Object -First 1
        if (-not $user -or $user.passwordHash -ne (Hash-Password $password)) {
          Send-Json $res 401 @{ message = "Invalid email or password." }
          continue
        }
        $sid = [Guid]::NewGuid().ToString("N")
        $sessions[$sid] = $user.id
        $res.SetCookie((New-Object System.Net.Cookie("SERVICEPILOT_SESSION", $sid, "/")))
        Send-Json $res 200 (Clean-User $user)
        continue
      }

      if ($path -eq "/api/auth/logout" -and $method -eq "POST") {
        if ($cookie -and $sessions.ContainsKey($cookie.Value)) {
          $sessions.Remove($cookie.Value)
        }
        Send-Json $res 204 $null
        continue
      }

      if ($path -eq "/api/auth/me" -and $method -eq "GET") {
        if (-not $sessionUser) {
          Send-Json $res 401 @{ message = "Not signed in." }
          continue
        }
        Send-Json $res 200 (Clean-User $sessionUser)
        continue
      }

      if ($path -match "^/api/auth/(\d+)/profile$" -and $method -eq "PATCH") {
        if (-not $sessionUser) { Send-Json $res 401 @{ message = "Please sign in first." }; continue }
        $targetId = [int]$Matches[1]
        if ([int]$sessionUser.id -ne $targetId -and $sessionUser.role -ne "ADMIN") {
          Send-Json $res 403 @{ message = "You can only edit your own profile." }
          continue
        }
        $user = $db.users | Where-Object { [int]$_.id -eq $targetId } | Select-Object -First 1
        if (-not $user) { Send-Json $res 404 @{ message = "User not found." }; continue }
        $body = Read-JsonBody $req
        if ($body.name) { $user.name = ($body.name + "").Trim() }
        if ($null -ne $body.phone) { $user.phone = ($body.phone + "").Trim() }
        if ($body.avatar) { $user.avatar = $body.avatar }
        Save-Db $db
        Send-Json $res 200 (Clean-User $user)
        continue
      }

      if ($path -eq "/api/bookings" -and $method -eq "POST") {
        if (-not $sessionUser) { Send-Json $res 401 @{ message = "Please sign in first." }; continue }
        $body = Read-JsonBody $req
        $booking = [pscustomobject]@{
          id = $db.nextBookingId++
          userId = [int]$sessionUser.id
          customerName = ($body.customerName + "").Trim()
          email = ($body.email + "").Trim().ToLower()
          phone = ($body.phone + "").Trim()
          service = ($body.service + "").Trim()
          date = ($body.date + "").Trim()
          timeSlot = ($body.timeSlot + "").Trim()
          address = ($body.address + "").Trim()
          description = if ($body.description) { ($body.description + "").Trim() } else { $null }
          latitude = $body.latitude
          longitude = $body.longitude
          status = "PENDING"
          providerTrackingActive = $false
          providerLatitude = $null
          providerLongitude = $null
          providerLocationUpdatedAt = $null
          rating = $null
          reviewComment = $null
          createdAt = (Get-Date).ToString("o")
          completedAt = $null
        }
        $db.bookings = @($booking) + @($db.bookings)
        Save-Db $db
        Send-Json $res 201 $booking
        continue
      }

      if ($path -eq "/api/bookings" -and $method -eq "GET") {
        if (-not $sessionUser -or $sessionUser.role -ne "ADMIN") {
          Send-Json $res 403 @{ message = "Admin access required." }
          continue
        }
        Send-Json $res 200 @($db.bookings)
        continue
      }

      if ($path -match "^/api/bookings/user/(\d+)$" -and $method -eq "GET") {
        if (-not $sessionUser) { Send-Json $res 401 @{ message = "Please sign in first." }; continue }
        $uid = [int]$Matches[1]
        if ([int]$sessionUser.id -ne $uid -and $sessionUser.role -ne "ADMIN") {
          Send-Json $res 403 @{ message = "Access denied." }
          continue
        }
        $list = @($db.bookings | Where-Object { [int]$_.userId -eq $uid })
        Send-Json $res 200 $list
        continue
      }

      if ($path -match "^/api/bookings/(\d+)$" -and $method -eq "PATCH") {
        if (-not $sessionUser) { Send-Json $res 401 @{ message = "Please sign in first." }; continue }
        $id = [int]$Matches[1]
        $booking = $db.bookings | Where-Object { [int]$_.id -eq $id } | Select-Object -First 1
        if (-not $booking) { Send-Json $res 404 @{ message = "Booking not found." }; continue }
        $body = Read-JsonBody $req
        $booking.customerName = ($body.customerName + "").Trim()
        $booking.phone = ($body.phone + "").Trim()
        $booking.service = ($body.service + "").Trim()
        $booking.date = ($body.date + "").Trim()
        $booking.timeSlot = ($body.timeSlot + "").Trim()
        $booking.address = ($body.address + "").Trim()
        $booking.description = if ($body.description) { ($body.description + "").Trim() } else { $null }
        $booking.latitude = $body.latitude
        $booking.longitude = $body.longitude
        Save-Db $db
        Send-Json $res 200 $booking
        continue
      }

      if ($path -match "^/api/bookings/(\d+)/status$" -and $method -eq "PATCH") {
        if (-not $sessionUser -or $sessionUser.role -ne "ADMIN") { Send-Json $res 403 @{ message = "Admin access required." }; continue }
        $id = [int]$Matches[1]
        $booking = $db.bookings | Where-Object { [int]$_.id -eq $id } | Select-Object -First 1
        if (-not $booking) { Send-Json $res 404 @{ message = "Booking not found." }; continue }
        $nextStatus = $req.QueryString["status"]
        $booking.status = $nextStatus
        if ($nextStatus -eq "COMPLETED") {
          $booking.completedAt = (Get-Date).ToString("o")
          $booking.providerTrackingActive = $false
        } elseif ($nextStatus -eq "CANCELLED") {
          $booking.providerTrackingActive = $false
        }
        Save-Db $db
        Send-Json $res 200 $booking
        continue
      }

      if ($path -match "^/api/bookings/(\d+)/completion-request$" -and $method -eq "PATCH") {
        if (-not $sessionUser) { Send-Json $res 401 @{ message = "Please sign in first." }; continue }
        $id = [int]$Matches[1]
        $booking = $db.bookings | Where-Object { [int]$_.id -eq $id } | Select-Object -First 1
        if (-not $booking) { Send-Json $res 404 @{ message = "Booking not found." }; continue }
        $booking.status = "COMPLETION_REQUESTED"
        Save-Db $db
        Send-Json $res 200 $booking
        continue
      }

      if ($path -match "^/api/bookings/(\d+)/rating$" -and $method -eq "PATCH") {
        if (-not $sessionUser) { Send-Json $res 401 @{ message = "Please sign in first." }; continue }
        $id = [int]$Matches[1]
        $booking = $db.bookings | Where-Object { [int]$_.id -eq $id } | Select-Object -First 1
        if (-not $booking) { Send-Json $res 404 @{ message = "Booking not found." }; continue }
        $body = Read-JsonBody $req
        $booking.rating = [int]$body.rating
        $booking.reviewComment = $body.reviewComment
        Save-Db $db
        Send-Json $res 200 $booking
        continue
      }

      if ($path -match "^/api/bookings/(\d+)/tracking$") {
        if (-not $sessionUser -or $sessionUser.role -ne "ADMIN") { Send-Json $res 403 @{ message = "Admin access required." }; continue }
        $id = [int]$Matches[1]
        $booking = $db.bookings | Where-Object { [int]$_.id -eq $id } | Select-Object -First 1
        if (-not $booking) { Send-Json $res 404 @{ message = "Booking not found." }; continue }
        if ($method -eq "PATCH") {
          $body = Read-JsonBody $req
          $booking.providerTrackingActive = $true
          $booking.providerLatitude = $body.latitude
          $booking.providerLongitude = $body.longitude
          $booking.providerLocationUpdatedAt = (Get-Date).ToString("o")
        } elseif ($method -eq "DELETE") {
          $booking.providerTrackingActive = $false
          $booking.providerLatitude = $null
          $booking.providerLongitude = $null
          $booking.providerLocationUpdatedAt = $null
        }
        Save-Db $db
        Send-Json $res 200 $booking
        continue
      }

      if ($path -eq "/api/contact" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $msg = [pscustomobject]@{
          name = $body.name
          email = $body.email
          subject = $body.subject
          message = $body.message
          createdAt = (Get-Date).ToString("o")
        }
        $db.contacts += $msg
        Save-Db $db
        Send-Json $res 201 $msg
        continue
      }

      if ($path -eq "/api/ai/chat" -and $method -eq "POST") {
        $body = Read-JsonBody $req
        $t = ($body.message + "").ToLower()
        $rs = [char]0x20B9
        $reply = @{ reply = "I can diagnose Electrical, Plumbing, Home Cleaning, AC Repair, Painting, and Appliance Repair issues. Tell me what went wrong!"; recommendedService = $null; estimatedPrice = $null }
        if ($t -match "electric|light|fan|wiring|switch|spark") {
          $reply = @{ reply = "Switch off the main MCB if you see sparks. Book Electrical starting from ${rs}299."; recommendedService = "Electrical"; estimatedPrice = "${rs}299" }
        } elseif ($t -match "pipe|tap|leak|plumb|water|sink") {
          $reply = @{ reply = "Shut off the angle valve to stop leaking water. Book Plumbing starting from ${rs}249."; recommendedService = "Plumbing"; estimatedPrice = "${rs}249" }
        } elseif ($t -match "clean|kitchen|sofa|bathroom") {
          $reply = @{ reply = "Book Home Cleaning starting from ${rs}499 for deep sanitization."; recommendedService = "Home Cleaning"; estimatedPrice = "${rs}499" }
        } elseif ($t -match "ac|cool|filter|air") {
          $reply = @{ reply = "Turn off the AC if ice forms on coils. Book AC Repair starting from ${rs}399."; recommendedService = "AC Repair"; estimatedPrice = "${rs}399" }
        } elseif ($t -match "paint|wall|damp") {
          $reply = @{ reply = "Book Painting starting from ${rs}499 for walls and waterproofing."; recommendedService = "Painting"; estimatedPrice = "${rs}499" }
        } elseif ($t -match "fridge|washing|appliance|microwave") {
          $reply = @{ reply = "Unplug the unit before inspection. Book Appliance Repair starting from ${rs}349."; recommendedService = "Appliance Repair"; estimatedPrice = "${rs}349" }
        } elseif ($t -match "price|cost|rate") {
          $reply = @{ reply = "Starting prices: Electrical ${rs}299, Plumbing ${rs}249, Appliance ${rs}349, AC Repair ${rs}399, Cleaning ${rs}499, Painting ${rs}499."; recommendedService = $null; estimatedPrice = $null }
        }
        Send-Json $res 200 $reply
        continue
      }

      # Static frontend files
      $relPath = if ($path -eq "/") { "index.html" } else { $path.TrimStart("/") }
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $FrontendDir $relPath))
      if ($fullPath.StartsWith($FrontendDir) -and (Test-Path $fullPath -PathType Leaf)) {
        $ext = [System.IO.Path]::GetExtension($fullPath).ToLower()
        $mime = switch ($ext) {
          ".html" { "text/html; charset=utf-8" }
          ".css"  { "text/css; charset=utf-8" }
          ".js"   { "application/javascript; charset=utf-8" }
          ".svg"  { "image/svg+xml" }
          ".png"  { "image/png" }
          ".json" { "application/json; charset=utf-8" }
          default { "application/octet-stream" }
        }
        $bytes = [System.IO.File]::ReadAllBytes($fullPath)
        $res.StatusCode = 200
        $res.ContentType = $mime
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
        $res.Close()
        continue
      }

      Send-Json $res 404 @{ message = "Endpoint not found." }
    } catch {
      Send-Json $res 500 @{ message = $_.Exception.Message }
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
