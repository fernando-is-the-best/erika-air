// Where the Apex access server lives (the Cloudflare Worker in cloudflare/). Filled in once it is set up.
// These values are not secret: the server itself checks who may do what.
window.APEX_CLOUD = {
  api: '',              // e.g. 'https://apex-access.YOUR-NAME.workers.dev'
  googleClientId: '',   // the Google sign-in Client ID, the same one as GOOGLE_CLIENT_ID in cloudflare/wrangler.toml
};
