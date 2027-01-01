import { registerTranslations } from '../core/i18n/i18n.service';

registerTranslations({
  en: {
    'devPreview.ports': 'Development port previews',
    'devPreview.demo':
      'The demo has no development host. Connect to Termexo Desktop or Server and allow this port on the host to preview it.',
    'devPreview.hostHint':
      'Allow remote controllers to read pages and assets from an HTTP service on this host. Only allow trusted services without private data. Grants apply immediately and persist until revoked.',
    'devPreview.disabled': 'Off · no ports allowed',
    'devPreview.revoke': 'Revoke',
    'devPreview.port': 'Development port',
    'devPreview.allow': 'Allow this port',
    'devPreview.invalid':
      'Choose a new port from 1024–65535, other than the Termexo port. Up to 16 ports.',
    'devPreview.loading': 'Reading page from host…',
    'devPreview.snapshot': 'Host preview · scripts, forms and external connections are disabled.',
    'devPreview.partial': 'Some assets were skipped. Only resources on this port are included.',
    'devPreview.scripts':
      'This page needs JavaScript. Open it on the host or serve a pre-rendered version.',
    'devPreview.denied':
      'Port {port} is not authorized. Allow this port on the host in Remote access, or start Termexo Server with --preview-port {port}.',
    'devPreview.offline':
      'Could not reach the development server. Check that it serves HTTP on this host and try again.',
    'devPreview.invalidAddress':
      'Use http://localhost:PORT or http://127.0.0.1:PORT for a development preview.',
    'devPreview.unsupported': 'This content type cannot be previewed.',
    'devPreview.redirect':
      'The service returned a redirect. Enter the destination address directly.',
    'devPreview.large': 'The page is too large to preview.',
    'devPreview.busy': 'The host is processing other previews. Try again in a moment.',
    'devPreview.http': 'Development service returned HTTP {code}.',
    'devPreview.refresh': 'Reload from host',
    'devPreview.title': 'Development service on host',
  },
});
