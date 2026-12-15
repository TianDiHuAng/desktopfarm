' Desktop Farm launcher - no console window
' NOTE: keep this file ASCII-only. VBScript reads scripts as system ANSI (GBK on
' Chinese Windows), so UTF-8 Chinese text breaks string literals. All messages
' are in English here for that reason.

Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = scriptDir

exe = scriptDir & "\node_modules\electron\dist\electron.exe"

If Not fso.FileExists(exe) Then
  MsgBox "Electron not found." & vbCrLf & vbCrLf & _
         "Run this once in the project folder:" & vbCrLf & _
         "    npm install" & vbCrLf & vbCrLf & _
         "Folder: " & scriptDir, vbExclamation, "Desktop Farm"
  WScript.Quit 1
End If

' 0 = hidden window, False = do not wait for exit
sh.Run """" & exe & """ .", 0, False
