
import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { playQuery, replyMusicSuccess } from '../../services/music/musicActions.js';
import { createEmbed } from '../../utils/embeds.js';
import { logger } from '../../utils/logger.js';

export default {
    slashOnly: true,
    category: 'Music',

    data: new SlashCommandBuilder()
        .setName('play')
        .setDescription('Play a song or add it to the queue')
        .addStringOption((opt) =>
            opt
                .setName('query')
                .setDescription('Song name or URL')
                .setRequired(true),
        ),

    async execute(interaction, config, client) {
        try {
            // Get Discord client
            client = client || interaction.client;

            // Check voice channel
            const voiceChannel = interaction.member?.voice?.channel;

            if (!voiceChannel) {
                return interaction.reply({
                    content: '❌ You must join a voice channel first!',
                    flags: MessageFlags.Ephemeral,
                });
            }

            // Get search query
            const query = interaction.options.getString('query')?.trim();

            if (!query) {
                return interaction.reply({
                    content: '❌ Please provide a valid song name or URL.',
                    flags: MessageFlags.Ephemeral,
                });
            }

            // Defer interaction
            const deferred = await InteractionHelper.safeDefer(interaction, {
                flags: MessageFlags.Ephemeral,
            });

            if (!deferred) return;

            // Play song
            const result = await playQuery(client, interaction, query);

            if (!result) {
                throw new Error('Music service returned an empty result.');
            }

            // Send response
            await replyMusicSuccess(interaction, result.embed);

        } catch (error) {
            logger.error('Play command error:', error);

            const errorEmbed = createEmbed({
                title: 'Music Error',
                description: 'Unable to play this song. Please try again.',
                color: 'error',
            });

            try {
                if (interaction.deferred) {
                    await InteractionHelper.safeEditReply(interaction, {
                        content: null,
                        embeds: [errorEmbed],
                    });
                } else if (interaction.replied) {
                    await InteractionHelper.safeReply(interaction, {
                        embeds: [errorEmbed],
                        flags: MessageFlags.Ephemeral,
                    });
                } else {
                    await InteractionHelper.safeReply(interaction, {
                        embeds: [errorEmbed],
                        flags: MessageFlags.Ephemeral,
                    });
                }
            } catch (replyError) {
                logger.error('Play error response failed:', replyError);
            }
        }
    },
};
