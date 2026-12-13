// Called before a world/phase change, before the transition takes input ownership.
let dismiss: (() => void) | undefined
export function registerTransitionMenuCleanup(callback: () => void) { dismiss = callback }
export function closeTransitionMenus() { dismiss?.() }
