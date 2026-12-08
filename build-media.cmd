@echo off
rem Recompile l'assistant musique (.NET 8+ requis). Compile dans un dossier court (limite de 260 caracteres de Windows).
set B=%TEMP%\lt-media-build
rmdir /s /q "%B%" 2>nul
mkdir "%B%"
copy /y "%~dp0media-helper\*.cs*" "%B%\" >nul
pushd "%B%"
dotnet build -c Release -o out
popd
xcopy /y /q "%B%\out\*" "%~dp0bin\media\"
