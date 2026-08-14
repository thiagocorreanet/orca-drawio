/**
 * Wraps a promise with a rejection deadline.
 *
 * The Orca host API (`ctx.host.call`) settles only when the host replies and has no
 * timeout of its own, so every host call needs an explicit budget.
 */
export function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`))
    }, ms)

    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}
