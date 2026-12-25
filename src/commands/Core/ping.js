
import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
    data: new SlashCommandBuilder()
        .setName('ping')
        .setDescription("Checks the bot's latency and API speed"),

    // Prefix Command
    async prefixExecute(interaction) {
        try {
            const startTime = Date.now();

            const pingingMessage = await interaction.reply({
                content: '🏓 Pinging...',
            });

            const botLatency = Date.now() - startTime;
            const apiLatency = Math.round(interaction.client.ws.ping);

            const embed = createEmbed({
                title: '🏓 Pong!',
                description: 'Bot connection status',
            }).addFields(
                {
                    name: '🤖 Bot Latency',
                    value: `\`${botLatency}ms\``,
                    inline: true,
                },
                {
                    name: '🌐 API Latency',
                    value: `\`${apiLatency}ms\``,
                    inline: true,
                },
            );

            await pingingMessage.edit({
                content: null,
                embeds: [embed],
            });

        } catch (error) {
            logger.error('Ping prefix command error:', error);

            await interaction.channel?.send({
                embeds: [
                    createEmbed({
                        title: 'System Error',
                        description: 'Could not determine latency at this time.',
                        color: 'error',
                    }),
                ],
            }).catch(() => {});
        }
    },

    // Slash Command
    async execute(interaction) {
        try {
            const startTime = Date.now();

            const deferSuccess = await InteractionHelper.safeDefer(interaction);

            if (!deferSuccess) {
                logger.warn('Ping interaction defer failed', {
                    userId: interaction.user.id,
                    guildId: interaction.guildId,
                });
                return;
            }

            const botLatency = Date.now() - startTime;
            const apiLatency = Math.round(interaction.client.ws.ping);

            const embed = createEmbed({
                title: '🏓 Pong!',
                description: 'Bot connection status',
            }).addFields(
                {
                    name: '🤖 Bot Latency',
                    value: `\`${botLatency}ms\``,
                    inline: true,
                },
                {
                    name: '🌐 API Latency',
                    value: `\`${apiLatency}ms\``,
                    inline: true,
                },
            );

            await InteractionHelper.safeEditReply(interaction, {
                content: null,
                embeds: [embed],
            });

        } catch (error) {
            logger.error('Ping slash command error:', error);

            try {
                await InteractionHelper.safeReply(interaction, {
                    embeds: [
                        createEmbed({
                            title: 'System Error',
                            description: 'Could not determine latency at this time.',
                            color: 'error',
                        }),
                    ],
                    flags: MessageFlags.Ephemeral,
                });
            } catch (replyError) {
                logger.error('Failed to send ping error reply:', replyError);
            }
        }
    },
};

