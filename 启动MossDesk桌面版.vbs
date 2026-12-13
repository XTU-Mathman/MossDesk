Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")
AppDir = FSO.GetParentFolderName(WScript.ScriptFullName)
ElectronExe = AppDir & "\node_modules\electron\dist\electron.exe"

If Not FSO.FileExists(ElectronExe) Then
  MsgBox "Electron runtime not found. Please run npm install in " & AppDir, vbExclamation, "MossDesk"
  WScript.Quit 1
End If

WshShell.CurrentDirectory = AppDir
WshShell.Run """" & ElectronExe & """ .", 1, False
