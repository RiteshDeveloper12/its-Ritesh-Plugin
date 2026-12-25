
import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { joinVoiceChannel, replyMusicSuccess } from '../../services/music/musicActions.js';
import { deferMusicCommand } from '../../services/music/prefixSupport.js';
import { logger } from '../../utils/logger.js';

export default {
    category: 'Music',

    data: new SlashCommandBuilder()
        .setName('join')
        .setDescription('Join your voice channel without starting playback'),

    async execute(interaction, config, client) {
        try {
            // Validate guild
            if (!interaction.guild) {
                return interaction.reply({
                    content: '❌ This command can only be used in a server.',
                    flags: MessageFlags.Ephemeral,
                });
            }

            // Get client
            client = client || interaction.client;

            // Check user's voice channel
            const voiceChannel = interaction.member?.voice?.channel;

            if (!voiceChannel) {
                return interaction.reply({
                    content: '❌ You must join a voice channel first!',
                    flags: MessageFlags.Ephemeral,
                });
            }

            // Check bot permissions
            const permissions = voiceChannel.permissionsFor(
                interaction.guild.members.me
            );

            if (!permissions?.has('Connect')) {
                return interaction.reply({
                    content: '❌ I do not have permission to join that voice channel.',
                    flags: MessageFlags.Ephemeral,
                });
            }

            // Defer interaction
            await deferMusicCommand(interaction);

            // Join voice channel
            const embed = await joinVoiceChannel(client, interaction);

            // Send success response
            await replyMusicSuccess(interaction, embed);

        } catch (error) {
            logger.error('Join command error:', error);

            const errorMessage = {
                content: '❌ Failed to join the voice channel. Please try again.',
                embeds: [],
            };

            try {
                if (interaction.deferred) {
                    await interaction.editReply(errorMessage);
                } else if (interaction.replied) {
                    await interaction.followUp({
                        ...errorMessage,
                        flags: MessageFlags.Ephemeral,
                    });
                } else {
                    await interaction.reply({
                        ...errorMessage,
                        flags: MessageFlags.Ephemeral,
                    });
                }
            } catch (replyError) {
                logger.error('Join error response failed:', replyError);
            }
        }
    },
};
