import { app } from './app.ts';
import type { Env } from './env.ts';
import { runPass } from './watch/pass.ts';

export default {
  fetch: app.fetch,
  /** Surveillance des règles, une fois par minute. */
  async scheduled(controller, env) {
    const report = await runPass(env.DB, Date.now());
    console.log(
      JSON.stringify({
        level: 'info',
        message: report ? 'Contrôle des règles' : 'Contrôle déjà en cours',
        planned: controller.scheduledTime,
        ...report,
      }),
    );
  },
} satisfies ExportedHandler<Env>;
