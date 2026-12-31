import {Command} from '@oclif/core'
import {runMetabase} from '../../lib/metabase-access.js'

export default class MetabaseExec extends Command {
  static description = 'Run the official mb CLI for production Metabase with your Cloudflare Access session.'
  static examples = ['<%= config.bin %> metabase exec -- card list --profile pima-production']
  static strict = false

  async run(): Promise<void> {
    const args = this.argv[0] === '--' ? this.argv.slice(1) : this.argv
    if (!args.length) this.error('Supply an mb command after --.')
    const code = await runMetabase(args)
    if (code) this.exit(code)
  }
}
