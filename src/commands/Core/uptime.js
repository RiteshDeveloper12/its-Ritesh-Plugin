
import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

const OWNER_ID = '1159866660199608441';

export default {
  data: new SlashCommandBuilder()
    .setName("uptime")
    .setDescription("Check how long the bot has been online"),

  async execute(interaction) {
    // Owner-only permission check
    if (interaction.user.id !== OWNER_ID) {
      return interaction.reply({
        content: '<:minecraft_deny:1489547296738906122> Only the bot Developer can use this command.',
        flags: MessageFlags.Ephemeral,
      });
    }

    try {
      await InteractionHelper.safeDefer(interaction);

      let totalSeconds = interaction.client.uptime / 1000;

      let days = Math.floor(totalSeconds / 86400);
      totalSeconds %= 86400;

      let hours = Math.floor(totalSeconds / 3600);
      totalSeconds %= 3600;

      let minutes = Math.floor(totalSeconds / 60);
      let seconds = Math.floor(totalSeconds % 60);

      const uptimeStr = `${days}d ${hours}h ${minutes}m ${seconds}s`;

      await InteractionHelper.safeEditReply(interaction, {
        embeds: [createEmbed({
          title: "System Uptime",
          description: `\`\`\`${uptimeStr}\`\`\``
        })],
      });

    } catch (error) {
      logger.error('Uptime command error:', error);

      try {
        await InteractionHelper.safeEditReply(interaction, {
          embeds: [createEmbed({
            title: 'System Error',
            description: 'Could not compute uptime.',
            color: 'error'
          })],
        });
      } catch (replyError) {
        logger.error('Failed to send error reply:', replyError);
      }
    }
  },
};
