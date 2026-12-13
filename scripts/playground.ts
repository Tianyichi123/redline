import { startPlayground } from './servers.ts'

const app = await startPlayground()
process.stdout.write(`Playground   ${app.target}\nRedline      ${app.proxy.url}\n`)
const stop = () => { void app.close() }
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
