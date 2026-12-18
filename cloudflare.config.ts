// Cloudflare Workers static-assets deploy for micro synth, used by
// deploy/cloudflare.sh. The worker answers only on a custom domain added in
// the Cloudflare dashboard (micro-synth.ddbuild.dev); workers.dev and
// preview URLs stay off.
export default {
  worker: {
    name: 'micro-synth',
    compatibilityDate: '2026-12-18',
    workersDev: false,
    previewUrls: false,
  },
};
