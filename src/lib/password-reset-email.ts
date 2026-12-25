import { MARK_COLORS } from "./brand-mark";

const SUBJECT = "Reset your JotTrade password";
const INTRO = "Use this link to set a new JotTrade password:";
const EXPIRY = "The link expires in 1 hour and works one time.";
const IGNORE = "If you did not ask for a password reset, ignore this email.";

/** `ink-soft` of `src/styles.css`. An email cannot read the theme. */
const SOFT = { light: "#5c5c5c", dark: "#a3a3a3" };

const escapeHtml = (text: string) =>
	text
		.replaceAll("&", "&amp;")
		.replaceAll('"', "&quot;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");

/** The email of a password reset, as text and as a page. Both hold the same link and the same rules. */
export function passwordResetEmail(url: string) {
	const { light, dark } = MARK_COLORS;
	const link = escapeHtml(url);
	const icon = escapeHtml(new URL("/icons/icon-192.png", url).href);
	const soft = `class="soft" style="margin:0 0 8px;font-size:13px;line-height:20px;color:${SOFT.light}"`;
	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark">
<title>${SUBJECT}</title>
<style>
@media (prefers-color-scheme:dark){
.page{background:${dark.ground}!important;color:${dark.ink}!important}
.soft{color:${SOFT.dark}!important}
.button{background:${dark.ink}!important;color:${dark.ground}!important}
}
</style>
</head>
<body class="page" style="margin:0;background:${light.ground};color:${light.ink};font-family:'Instrument Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:420px;text-align:left"><tr><td>
<p style="margin:0 0 32px;font-size:15px;font-weight:600"><img src="${icon}" width="24" height="24" alt="" style="vertical-align:middle;margin-right:8px;border:0">JotTrade</p>
<h1 style="margin:0 0 20px;font-size:20px;line-height:28px;font-weight:500">Set a new password</h1>
<p style="margin:0 0 24px"><a class="button" href="${link}" style="display:inline-block;padding:11px 16px;border-radius:6px;background:${light.ink};color:${light.ground};font-size:14px;font-weight:500;text-decoration:none">Set a new password</a></p>
<p ${soft}>${EXPIRY}</p>
<p ${soft}>${IGNORE}</p>
<p class="soft" style="margin:24px 0 0;font-size:12px;line-height:18px;color:${SOFT.light};word-break:break-all">If the button does not work, open this address:<br>${link}</p>
</td></tr></table>
</td></tr></table>
</body>
</html>`;
	return {
		subject: SUBJECT,
		text: [INTRO, url, EXPIRY, IGNORE].join("\n\n"),
		html,
	};
}
