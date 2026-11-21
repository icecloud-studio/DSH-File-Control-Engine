/** Shared prompt/denial copy about the shell policy. */
export function shellPolicyText(mode) {
  switch (mode) {
    case 'deny':
      return 'Shell policy: while any protected location exists, every shell command (pwsh/bash) and terminal input is denied.'
    case 'off':
      return 'Shell policy: shell command text is not checked. Accessing a protected location through a shell command remains forbidden by policy.'
    default:
      return 'Shell policy: shell commands whose text mentions a protected path (including ~, $HOME and %USERPROFILE% forms) are denied. Do not construct the path indirectly to evade this check.'
  }
}
