# The Eighth Shirt voice booth

Run `pnpm career:voices` from the game checkout on the computer with your microphone.
You need the project's packages (`pnpm install`) and [uv](https://docs.astral.sh/uv/).
First launch downloads Python dependencies and the [OpenVoice V2 ONNX models](https://huggingface.co/moonbox-dev/OpenVoiceV2-ONNX).
The booth opens in your browser and accepts connections only from this computer.
Press Ctrl+C in the terminal to stop it.

1. Pick a character and a line. Read the preceding cue or play the game line.
2. Record your performance or import a clean take up to 30 seconds and 32 MB.
   Act out the pauses, emphasis and accent. The converter uses a game clip as its voice reference.
3. Listen to both versions. Adjust the voice or strength and choose **Convert again** to reuse your performance.
4. **Save WAV** downloads the conversion. **Approve take** puts a game-ready MP3 in
   `~/Eighth Shirt/approved`, replacing any previous approval for that line.

Audio processing stays local. Each conversion keeps the original recording, settings,
WAV and MP3 in its own folder under `~/Eighth Shirt/takes`. Set `CAREER_BOOTH` to
choose another working directory. Reopening the booth resumes at the first unapproved line.

Approving a take leaves the game untouched. To audition a recording in the game,
copy its approved MP3 into `public/career/voice/` with the same filename. Review
those replacements before publishing them through a pull request.
