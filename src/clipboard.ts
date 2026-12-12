export async function copyText(text: string, field: HTMLTextAreaElement | null) {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    field?.focus()
    field?.select()
    if (!field || !document.execCommand('copy')) {
      throw new Error('Clipboard access is unavailable. Use your keyboard to copy the selected draft.')
    }
  }
}
