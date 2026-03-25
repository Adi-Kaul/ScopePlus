const FIREBASE_MESSAGE_CHANNEL = "GRADEREVIEW_AUTH"

export function postTokenToExtension(token, uid) {
  window.postMessage(
    { type: FIREBASE_MESSAGE_CHANNEL, token, uid },
    window.location.origin
  )
}
