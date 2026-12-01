/** The site template's loaders of special sections, for app tests that render template code (none load). */
export const customLoaders: Record<string, () => Promise<{ default: unknown }>> = {};
