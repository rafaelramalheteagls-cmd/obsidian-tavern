; Per-user installer. scripts/package-windows.mjs passes Version, Source and Output.
[Setup]
AppId={{B6E0C0B6-3B0F-4B52-9C59-5E0B6B3A7D11}
AppName=Obsidian Tavern
AppVersion={#Version}
AppPublisher=Obsidian Tavern
DefaultDirName={localappdata}\Programs\Obsidian Tavern
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
AppMutex=ObsidianTavern.Running
SetupIconFile={#Source}\icon.ico
UninstallDisplayIcon={app}\Obsidian Tavern.exe
OutputDir={#Output}
OutputBaseFilename=ObsidianTavern-Setup-{#Version}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ShowLanguageDialog=auto

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

; Replaced files from an older version must not linger beside the new ones. Chats live elsewhere.
[InstallDelete]
Type: filesandordirs; Name: "{app}\app"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Obsidian Tavern"; Filename: "{app}\Obsidian Tavern.exe"
Name: "{autodesktop}\Obsidian Tavern"; Filename: "{app}\Obsidian Tavern.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Obsidian Tavern.exe"; Description: "{cm:LaunchProgram,Obsidian Tavern}"; Flags: nowait postinstall skipifsilent

[CustomMessages]
en.KeptData=Your chats, characters and settings were kept in:
ptbr.KeptData=Suas conversas, personagens e configurações foram mantidos em:

[Code]
procedure CurUninstallStepChanged(Step: TUninstallStep);
var Data: String;
begin
  Data := ExpandConstant('{localappdata}\Obsidian Tavern');
  if (Step = usPostUninstall) and DirExists(Data) and not UninstallSilent then
    MsgBox(CustomMessage('KeptData') + #13#10 + Data, mbInformation, MB_OK);
end;
