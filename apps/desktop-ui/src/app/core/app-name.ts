/** Terminex is a fork of Termexo (https://github.com/gemron/Termexo). */
export const APP_NAME = 'Terminex';

/** Texts that are about the original project: its server, its updates and its links. */
const ABOUT_ORIGINAL = /^(update|projectLinks|remoteServerSetup)\./;

/**
 * Puts this app's name into a text written for Termexo.
 *
 * The texts themselves stay as they are, so changes to the original can still be merged in.
 */
export function withAppName(key: string, text: string): string {
  return ABOUT_ORIGINAL.test(key) ? text : text.replace(/Termexo(?! Server)/g, APP_NAME);
}
