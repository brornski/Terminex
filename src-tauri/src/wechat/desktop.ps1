$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
$payload = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__TERMEXO_PAYLOAD__')) | ConvertFrom-Json
$AE = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]::Descendants
__TERMEXO_TARGET_RESOLUTION__
__TERMEXO_WINDOW_ACTIVATION__
function Match-Elements($root, $property, $value) {
    $condition = [System.Windows.Automation.PropertyCondition]::new($property, $value)
    $found = $root.FindAll($scope, $condition)
    $result = @()
    for ($i=0; $i -lt $found.Count; $i++) { $result += $found.Item($i) }
    return ,$result
}
function Pattern($element, $identifier) {
    $pattern = $null
    if (-not $element.TryGetCurrentPattern($identifier, [ref]$pattern)) { throw 'WeChat accessibility action unavailable. Nothing sent.' }
    return $pattern
}
function Chat-Title($root) {
    $all = Match-Elements $root $AE::ControlTypeProperty ([System.Windows.Automation.ControlType]::Text)
    $titles = @($all | Where-Object { $_.Current.AutomationId.EndsWith('.current_chat_name_label') })
    if ($titles.Count -ne 1) { return '' }
    return $titles[0].Current.Name
}
function Chat-Input($root) {
    $inputs = Match-Elements $root $AE::AutomationIdProperty 'chat_input_field'
    if ($inputs.Count -ne 1) { throw 'Ambiguous WeChat message field. Nothing sent.' }
    return $inputs[0]
}
function Search-Matches($root, [string]$target = $payload.target) {
    $lists = Match-Elements $root $AE::AutomationIdProperty 'search_list'
    $lists = @($lists | Where-Object { -not $_.Current.IsOffscreen })
    if ($lists.Count -ne 1) { return @{Elements=@(); Signature=''; Truncated=$false} }
    $children = $lists[0].FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
    $rows = @()
    $elements = @()
    for ($i=0; $i -lt $children.Count; $i++) {
        $element = $children.Item($i)
        if ($element.Current.ControlType -ne [System.Windows.Automation.ControlType]::ListItem) { continue }
        $elements += $element
        $rows += @{Name=$element.Current.Name; Id=$element.Current.AutomationId}
    }
    $parsed = Resolve-SearchRows $rows $target
    $resolvedElements = @($parsed.Indices | ForEach-Object { $elements[$_] })
    $signature = ($resolvedElements | ForEach-Object { $_.GetRuntimeId() -join '.' }) -join '|'
    return @{Elements=$resolvedElements; Signature=$signature; Truncated=$parsed.Truncated}
}
function Chat-Opened($root, [string]$target = $payload.target) {
    $lists = Match-Elements $root $AE::AutomationIdProperty 'search_list'
    $lists = @($lists | Where-Object { -not $_.Current.IsOffscreen })
    return ($lists.Count -eq 0 -and (Chat-Title $root) -ceq $target)
}
function Wait-Chat($root, [string]$target = $payload.target) {
    $stable = 0
    for ($i=0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 150
        if (Chat-Opened $root $target) { $stable++ } else { $stable=0 }
        if ($stable -ge 3) { return $true }
    }
    return $false
}
function Valid-SearchPopup($info, $mainHandle, $processId) {
    return ($info.Owner -eq $mainHandle -and $info.ProcessId -eq $processId -and
        $info.Class.StartsWith('Qt',[StringComparison]::Ordinal) -and
        $info.Class.EndsWith('QWindowToolSaveBits',[StringComparison]::Ordinal))
}
function Search-ClickRoot($element, $mainRoot) {
    Initialize-WindowApi
    $rect = $element.Current.BoundingRectangle
    if ($rect.IsEmpty -or $rect.Width -lt 2 -or $rect.Height -lt 2) { throw 'Search result position unavailable.' }
    $hitRoot = [TermexoWeChatWindow]::RootAt([int][Math]::Floor($rect.X+$rect.Width/2),[int][Math]::Floor($rect.Y+$rect.Height/2))
    $mainHandle = [IntPtr]::new($mainRoot.Current.NativeWindowHandle)
    if ($hitRoot -eq $mainHandle) { return $mainRoot }
    $info = @{Owner=[TermexoWeChatWindow]::OwnerOf($hitRoot);ProcessId=[TermexoWeChatWindow]::ProcessOf($hitRoot);Class=[TermexoWeChatWindow]::ClassOf($hitRoot)}
    if (-not (Valid-SearchPopup $info $mainHandle $mainRoot.Current.ProcessId)) { throw 'Another window covers the result. No click.' }
    # Search lives in a separate Qt tool window owned by WeChat. This exception
    # applies only to the exact resolved search row, never to the Send button.
    $popup = Window-Element $hitRoot
    if ([IntPtr]::new($popup.Current.NativeWindowHandle) -ne $hitRoot) { throw 'Unverified WeChat search popup. No click.' }
    return $popup
}
function Wait-SearchSelection($root, [string]$target, $searchValue) {
    $stable = 0
    $signature = ''
    for ($round=0; $round -lt 24; $round++) {
        Start-Sleep -Milliseconds 150
        if ($searchValue.Current.Value -cne $target) { throw 'WeChat search changed. Nothing sent.' }
        $found = Search-Matches $root $target
        if ($found.Truncated) { throw 'Search results truncated. Cannot rule out duplicate names. Nothing sent.' }
        if ($found.Elements.Count -gt 1) { throw 'Multiple contacts or groups share this name. Nothing sent.' }
        if ($found.Elements.Count -ne 1) { $stable=0; $signature=''; continue }
        try {
            $clickRoot = Search-ClickRoot $found.Elements[0] $root
            $snapshot = Click-Snapshot $found.Elements[0] $clickRoot
            if ($null -eq $snapshot) { $stable=0; $signature=''; continue }
            $fresh = $snapshot.Signature+'|'+$clickRoot.Current.NativeWindowHandle
            if ($fresh -ceq $signature) { $stable++ } else { $stable=1; $signature=$fresh }
            if ($stable -ge 4) { return @{Element=$found.Elements[0];Root=$clickRoot} }
        } catch { $stable=0; $signature='' }
    }
    throw 'No stable unique WeChat result. Nothing sent.'
}
function Open-TargetChat($root, $processId, [string]$target) {
    $searches = Match-Elements $root $AE::ControlTypeProperty ([System.Windows.Automation.ControlType]::Edit)
    $searches = @($searches | Where-Object { $_.Current.Name -in @('搜索','Search') })
    if ($searches.Count -ne 1) { throw 'Ambiguous WeChat search box. Nothing sent.' }
    $searchValue = Pattern $searches[0] ([System.Windows.Automation.ValuePattern]::Pattern)
    if (-not [string]::IsNullOrEmpty($searchValue.Current.Value)) { throw 'Clear the WeChat search box first. Nothing sent.' }
    try {
        $searches[0].SetFocus()
        $searchValue.SetValue($target)
        $selection = Wait-SearchSelection $root $target $searchValue
        $identity = $selection.Element.GetRuntimeId() -join '.'
        Verified-Click $selection.Element $processId {
            $fresh = Search-Matches $root $target
            if ($searchValue.Current.Value -cne $target -or $fresh.Truncated -or $fresh.Elements.Count -ne 1 -or
                ($fresh.Elements[0].GetRuntimeId() -join '.') -cne $identity) { throw 'Search result changed before selection. Nothing sent.' }
        } $selection.Root
        if (-not (Wait-Chat $root $target)) { throw 'Chat failed to open or title mismatch. Nothing sent.' }
        return 'Verified search popup, selected one result and matched the full chat title'
    } finally {
        try { if ($searchValue.Current.Value -ceq $target) { $searchValue.SetValue('') } } catch { }
    }
}
function Valid-ClickBounds($rect, $parentRect, $windowRect) {
    return (-not $rect.IsEmpty -and $rect.Width -ge 2 -and $rect.Height -ge 2 -and
        -not [double]::IsInfinity($rect.X) -and -not [double]::IsInfinity($rect.Y) -and
        $parentRect.Contains($rect) -and $windowRect.Contains($rect))
}
function Click-Snapshot($element, $windowRoot) {
    if ($element.Current.IsOffscreen -or -not $element.Current.IsEnabled) { return $null }
    $rect = $element.Current.BoundingRectangle
    $parent = [System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($element)
    if ($null -eq $parent -or -not (Valid-ClickBounds $rect $parent.Current.BoundingRectangle $windowRoot.Current.BoundingRectangle)) { return $null }
    Initialize-WindowApi
    if ([TermexoWeChatWindow]::RootAt([int][Math]::Floor($rect.X+$rect.Width/2),[int][Math]::Floor($rect.Y+$rect.Height/2)) -ne [IntPtr]::new($windowRoot.Current.NativeWindowHandle)) { return $null }
    return @{Rectangle=$rect; Signature=(($element.GetRuntimeId() -join '.')+'|'+$rect.ToString()+'|'+$parent.Current.BoundingRectangle.ToString()+'|'+$windowRoot.Current.BoundingRectangle.ToString())}
}
function Valid-ClickHit($chain, $identity, $processId, $windowHandle) {
    foreach ($node in $chain) {
        if ($node.Identity -ceq $identity -and $node.ProcessId -eq $processId) { return $true }
    }
    # WeChat's Qt provider sometimes returns only the native window, even over a
    # correctly positioned control. Accept that exact root only; another control,
    # owned popup, process or window never qualifies for this path.
    return ($chain.Count -gt 0 -and $chain[0].IsWindow -and
        $chain[0].WindowHandle -eq $windowHandle -and $chain[0].ProcessId -eq $processId)
}
function Verified-Click($element, $processId, [scriptblock]$beforeClick = {}, $windowRoot, [switch]$CheckOnly) {
    if (-not ('TermexoWeChatMouse' -as [type])) {
        Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class TermexoWeChatMouse {
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int X; public int Y; }
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
    public static uint ForegroundProcess() { uint process; GetWindowThreadProcessId(GetForegroundWindow(), out process); return process; }
    public static bool SameRootAt(int x, int y, IntPtr window) { return GetAncestor(WindowFromPoint(new Point { X=x, Y=y }), 2) == window; }
}
'@
    }
    $snapshot = Click-Snapshot $element $windowRoot
    if ($null -eq $snapshot) { throw 'Target hidden or unavailable. Nothing sent.' }
    $rect = $snapshot.Rectangle
    $point = [System.Windows.Point]::new([Math]::Floor($rect.X+$rect.Width/2), [Math]::Floor($rect.Y+$rect.Height/2))
    $identity = $element.GetRuntimeId() -join '.'
    $windowHandle = [IntPtr]::new($windowRoot.Current.NativeWindowHandle)
    function Check-Hit {
        if ([TermexoWeChatMouse]::ForegroundProcess() -ne $processId) { throw 'WeChat lost focus. No click.' }
        $fresh = Click-Snapshot $element $windowRoot
        if ($null -eq $fresh -or $fresh.Signature -cne $snapshot.Signature) { throw 'Target still moving. No click.' }
        if (-not [TermexoWeChatMouse]::SameRootAt([int]$point.X,[int]$point.Y,$windowHandle)) { throw 'Another window covers the button. No click.' }
        $hit = $AE::FromPoint($point)
        $chain = @()
        for ($depth=0; $depth -lt 12 -and $null -ne $hit; $depth++) {
            $chain += @{Identity=($hit.GetRuntimeId() -join '.'); ProcessId=$hit.Current.ProcessId; IsWindow=($hit.Current.ControlType -eq [System.Windows.Automation.ControlType]::Window); WindowHandle=$hit.Current.NativeWindowHandle}
            $hit = [System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($hit)
        }
        if (-not (Valid-ClickHit $chain $identity $processId $windowHandle.ToInt64())) { throw 'Target mismatch. No click.' }
    }
    Check-Hit
    if ($CheckOnly) { return @{status='ready'; detail='Verified button bounds, window and accessibility target. Mouse unchanged.'} }
    $old = [TermexoWeChatMouse+Point]::new()
    [void][TermexoWeChatMouse]::GetCursorPos([ref]$old)
    if (-not [TermexoWeChatMouse]::SetCursorPos([int]$point.X,[int]$point.Y)) { throw 'Cannot locate verified target. No click.' }
    try {
        Start-Sleep -Milliseconds 150
        Check-Hit
        & $beforeClick
        [TermexoWeChatMouse]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
        try { Start-Sleep -Milliseconds 60 } finally { [TermexoWeChatMouse]::mouse_event(4,0,0,0,[UIntPtr]::Zero) }
    } finally {
        $current = [TermexoWeChatMouse+Point]::new()
        [void][TermexoWeChatMouse]::GetCursorPos([ref]$current)
        if ($current.X -eq $point.X -and $current.Y -eq $point.Y) { [void][TermexoWeChatMouse]::SetCursorPos($old.X,$old.Y) }
    }
}
function Wait-SendButton($root, [string]$target, [string]$message) {
    $stable = 0
    $signature = ''
    for ($round=0; $round -lt 40; $round++) {
        Start-Sleep -Milliseconds 150
        $current = Pattern (Chat-Input $root) ([System.Windows.Automation.ValuePattern]::Pattern)
        if ((Chat-Title $root) -cne $target -or $current.Current.Value -cne $message) {
            throw 'Target or draft changed. Check your WeChat draft. Nothing sent.'
        }
        $allButtons = Match-Elements $root $AE::ControlTypeProperty ([System.Windows.Automation.ControlType]::Button)
        $buttons = @($allButtons | Where-Object { $_.Current.Name -in @('发送','Send') })
        if ($buttons.Count -ne 1) { throw 'Ambiguous Send button. Check your draft. Nothing sent.' }
        $snapshot = Click-Snapshot $buttons[0] $root
        if ($null -eq $snapshot) { $stable=0; $signature=''; continue }
        if ($snapshot.Signature -ceq $signature) { $stable++ } else { $stable=1; $signature=$snapshot.Signature }
        if ($stable -ge 4) { return $buttons[0] }
    }
    throw 'Unstable Send button. Check your draft. Nothing sent.'
}
function Submit-Message($root, $processId, [string]$target, [string]$message, [ref]$attempted) {
    if ((Chat-Title $root) -cne $target) { throw 'Chat changed. Nothing sent.' }
    $input = Chat-Input $root
    $value = Pattern $input ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($value.Current.IsReadOnly -or -not [string]::IsNullOrEmpty($value.Current.Value)) {
        throw 'Message field read-only or contains a draft. Nothing sent.'
    }
    $messageId = 'chat_message_list.qt_scrollarea_viewport.chat_bubble_item_view'
    $existing = Match-Elements $root $AE::AutomationIdProperty $messageId
    $previous = @($existing | Where-Object { $_.Current.Name -ceq $message } | ForEach-Object { $_.GetRuntimeId() -join '.' })
    $script:stage = 'Enter message'
    $value.SetValue($message)
    $script:stage = 'Wait for Send'
    $button = Wait-SendButton $root $target $message
    $script:stage = 'Verify before clicking'
    Verified-Click $button $processId {
        $current = Pattern (Chat-Input $root) ([System.Windows.Automation.ValuePattern]::Pattern)
        if ((Chat-Title $root) -cne $target -or $current.Current.Value -cne $message) {
            throw 'Chat or draft changed before sending. Check your draft. Nothing sent.'
        }
        $attempted.Value = $true
        $script:stage = 'Click Send'
    } $root
    $script:stage = 'Confirm new message'
    for ($round=0; $round -lt 20; $round++) {
        Start-Sleep -Milliseconds 150
        if ((Chat-Title $root) -cne $target) { throw 'Chat changed after sending. Result unknown. No automatic retry.' }
        $current = Pattern (Chat-Input $root) ([System.Windows.Automation.ValuePattern]::Pattern)
        $allMessages = Match-Elements $root $AE::AutomationIdProperty $messageId
        $messages = @($allMessages | Where-Object { $_.Current.Name -ceq $message -and ($_.GetRuntimeId() -join '.') -cnotin $previous })
        if ([string]::IsNullOrEmpty($current.Current.Value) -and $messages.Count -gt 0) {
            return @{status='submitted'; detail='Message appeared in WeChat and the field cleared. Delivery and read status unknown.'}
        }
    }
    throw 'Send clicked but no new message confirmed. Check manually. No automatic retry.'
}
$submitted = $false
$stage = 'Restore WeChat window'
try {
    $window = Find-WechatWindow
    $root = Ready-WechatWindow $window
    $wechatProcessId = $root.Current.ProcessId
    if ($root.Current.Name -notin @('微信','Weixin','WeChat')) { throw 'No signed-in WeChat window found. Nothing sent.' }
    $stage = 'Check for existing draft'
    # Never replace a user's existing chat draft, even when it belongs to a different chat.
    $oldInput = Chat-Input $root
    $oldValue = Pattern $oldInput ([System.Windows.Automation.ValuePattern]::Pattern)
    if (-not [string]::IsNullOrEmpty($oldValue.Current.Value)) { throw 'Handle the existing WeChat draft first. Nothing sent.' }
    $stage = 'Find and open chat'
    $activation = Open-TargetChat $root $wechatProcessId ([string]$payload.target)
    $input = Chat-Input $root
    $value = Pattern $input ([System.Windows.Automation.ValuePattern]::Pattern)
    if ($value.Current.IsReadOnly -or -not [string]::IsNullOrEmpty($value.Current.Value)) { throw 'Message field read-only or contains a draft. Nothing sent.' }
    $buttons = Match-Elements $root $AE::ControlTypeProperty ([System.Windows.Automation.ControlType]::Button)
    $buttons = @($buttons | Where-Object { $_.Current.Name -in @('发送','Send') })
    if ($buttons.Count -ne 1) { throw 'Ambiguous Send button. Nothing entered or sent.' }
    if ($payload.mode -eq 'probe') {
        if ($buttons[0].Current.IsOffscreen -or $buttons[0].Current.BoundingRectangle.IsEmpty) { throw 'Send button hidden. Nothing sent.' }
        @{status='ready'; detail=('One chat matched. The field is empty and editable. Send is visible. Nothing entered or sent. Steps: '+($activation -join ' → ')+'. Verify actual sending separately.')} | ConvertTo-Json -Compress
        exit 0
    }
    Submit-Message $root $wechatProcessId ([string]$payload.target) ([string]$payload.message) ([ref]$submitted) | ConvertTo-Json -Compress
    exit 0
} catch {
    @{status=$(if ($submitted) {'uncertain'} else {'failed'}); detail=('['+$stage+'] '+$_.Exception.Message)} | ConvertTo-Json -Compress
    exit 0
}
