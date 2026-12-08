@echo off
cd /d "%~dp0backend-java"

where java >nul 2>&1
if errorlevel 1 (
  for /d %%D in ("%ProgramFiles%\Java\jdk*" "%ProgramFiles%\Eclipse Adoptium\jdk*" "%ProgramFiles%\Microsoft\jdk*" "%USERPROFILE%\.jdks\*") do (
    if exist "%%~fD\bin\java.exe" set "PATH=%%~fD\bin;%PATH%"
  )
)

where java >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Java 17+ is not installed or not in PATH.
  echo Install Eclipse Temurin JDK 17+ and Maven, then re-run this script.
  pause
  exit /b 1
)

if not defined SERVICEPILOT_ADMIN_EMAIL (
  echo [INFO] Admin sign-in is disabled until SERVICEPILOT_ADMIN_EMAIL and SERVICEPILOT_ADMIN_PASSWORD are set.
)

if exist "target\servicepilot-1.0.0.jar" (
  echo Starting ServicePilot AI ^(Java Spring Boot^) at http://localhost:8080
  start "" http://localhost:8080
  java -jar "target\servicepilot-1.0.0.jar"
  pause
  exit /b 0
)

where mvn >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Built JAR not found and Maven ^(mvn^) is not installed.
  echo Run: mvn package -DskipTests inside backend-java first, or use start-node.bat instead.
  pause
  exit /b 1
)

echo Building and starting ServicePilot AI ^(Java Spring Boot^) at http://localhost:8080
mvn spring-boot:run
pause
