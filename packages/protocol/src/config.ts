import { z } from 'zod'

const origin = z.url({ protocol: /^https?$/ }).refine((value) => {
  const url = URL.parse(value)
  return !!url && !url.username && !url.password && url.href === url.origin + '/'
}, 'Expected an HTTP(S) origin without credentials, path, query or fragment')
  .transform((value) => new URL(value).origin)

const port = z.int().min(1).max(65_535)
export const ProxyConfigSchema = z.strictObject({
  target: origin.optional(),
  root: z.string().trim().min(1).optional(),
  proxyPort: port.default(4399),
  autoIncrement: z.boolean().default(true),
})
export type ProxyOptions = z.input<typeof ProxyConfigSchema>
export type ProxyConfig = z.infer<typeof ProxyConfigSchema>

export const ProxyHealthSchema = z.object({
  status: z.literal('ok'),
  target: origin.nullable(),
  proxyPort: port,
})
export type ProxyHealth = z.infer<typeof ProxyHealthSchema>
