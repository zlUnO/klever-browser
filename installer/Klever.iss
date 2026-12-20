#define MyAppName "Клевер"
#define MyAppNameEn "Klever"
#define MyAppVersion "1.0.36"
#define MyAppPublisher "zlUnO"
#define MyAppURL "https://github.com/zlUnO/klever-browser"
#define MyAppExeName "Klever-win-x64.exe"

[Setup]
AppId={{8E4C7D2A-91F3-4B6E-A2C1-5F7D9E0B1A36}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
AppUpdatesURL={#MyAppURL}/releases
DefaultDirName={localappdata}\Klever
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\out
OutputBaseFilename=KleverSetup-x64
SetupIconFile=..\ui\clover.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\{#MyAppExeName}

[Languages]
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
russian.PortableTask=Запускать в портативном режиме (профиль рядом с программой)
english.PortableTask=Run in portable mode (store profile next to executable)
russian.RemoveProfile=Удалить также локальный профиль и данные пользователя (%LOCALAPPDATA%\Klever\Profile)?
english.RemoveProfile=Also remove local user profile and data (%LOCALAPPDATA%\Klever\Profile)?

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "portable"; Description: "{cm:PortableTask}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\out\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Code]
procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep = ssPostInstall) and WizardIsTaskSelected('portable') then
  begin
    SaveStringToFile(ExpandConstant('{app}\portable.flag'), '1', False);
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ProfileDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    ProfileDir := ExpandConstant('{localappdata}\Klever\Profile');
    if DirExists(ProfileDir) then
    begin
      if MsgBox(ExpandConstant('{cm:RemoveProfile}'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
        DelTree(ProfileDir, True, True, True);
    end;
  end;
end;
