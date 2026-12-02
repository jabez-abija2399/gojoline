/**
 * The page a site's email-list links open (confirm, unsubscribe), 2026-12-02. {site} is the site's
 * address and {email} the masked address; each text has a "Plain" twin for when the site is unknown.
 */
export const subscriptionEn = {
  metaTitle: "Your subscription",
  confirmTitle: "Confirm your subscription",
  confirmBody: "Press the button to get news from {site} by email at {email}.",
  confirmBodyPlain: "Press the button to get news from this site by email at {email}.",
  confirmButton: "Yes, subscribe me",
  confirmIgnore: "Didn't sign up? Close this page; nothing happens.",
  leaveTitle: "Unsubscribe",
  leaveBody: "Press the button to take {email} off the list of {site}.",
  leaveBodyPlain: "Press the button to take {email} off this site's list.",
  leaveButton: "Unsubscribe me",
  confirmedTitle: "You're subscribed",
  confirmed: "Thanks! You'll get news from {site}. You can take your email off this list at any time with the link in the email we sent you.",
  confirmedPlain: "Thanks! You'll get news from this site. You can take your email off this list at any time with the link in the email we sent you.",
  leftTitle: "You're unsubscribed",
  left: "We took your email off the list of {site}. If {site} already has your email, ask them to remove it.",
  leftPlain: "We took your email off this site's list. If the site already has your email, ask them to remove it.",
  deadTitle: "This link doesn't work any more",
  deadConfirm: "If you already confirmed, you're on the list. Otherwise, sign up on the site again.",
  deadLeave: "This address is already off the list.",
  tooManyTitle: "Please wait a little",
  tooMany: "Too many tries from your network. Please try again in a minute.",
  backTo: "Back to {site}",
  footnote: "Gojoline hosts this site's list. We only use your email for this list.",
};
