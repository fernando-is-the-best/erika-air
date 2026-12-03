// Where the Delta access server lives (the Cloudflare Worker in cloudflare/). Filled in once it is set up.
// These values are not secret: the server itself checks who may do what.
window.DELTA_CLOUD = {
  api: 'https://delta-access.lozano2fernando.workers.dev',
  googleClientId: '339032167788-73kmd2c8qadditqs0h340g5rs1r1r67v.apps.googleusercontent.com',   // the Google sign-in Client ID, the same one as GOOGLE_CLIENT_ID in cloudflare/wrangler.toml
};
