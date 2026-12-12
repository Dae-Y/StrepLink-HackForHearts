export async function copyText(text: string, field: HTMLTextAreaElement | null) {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    if (field?.isConnected && field.value === text) {
      field.focus()
      field.select()
      if (document.execCommand?.('copy')) return
    }
    throw new Error('Clipboard access is unavailable. Use manual copy for the approved draft.')
  }
}
