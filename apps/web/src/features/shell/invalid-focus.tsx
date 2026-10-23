import { useEffect } from 'react'

const invalid =
  'input[aria-invalid="true"], select[aria-invalid="true"], textarea[aria-invalid="true"], [role="radiogroup"][aria-invalid="true"] input'

// After a submit that the form's own check refuses, focus moves to the first field with an error,
// so a keyboard or screen reader user lands on the problem (its label, then its error through
// `aria-describedby`) instead of staying on the button with every error announced at once. One
// listener for every form on the page, dialogs and sections included; a form whose submit goes
// through leaves focus where it was.
export function InvalidFocus() {
  useEffect(() => {
    function onSubmit(event: SubmitEvent) {
      const form = event.target
      if (!(form instanceof HTMLFormElement)) return
      // The check runs as the submit is handled; look once it has drawn its errors.
      let frames = 0
      const look = () => {
        const field = form.querySelector<HTMLElement>(invalid)
        if (field) {
          if (!document.activeElement?.matches(invalid)) field.focus()
          return
        }
        if (frames++ < 5) requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    }
    document.addEventListener('submit', onSubmit, true)
    return () => document.removeEventListener('submit', onSubmit, true)
  }, [])
  return null
}
