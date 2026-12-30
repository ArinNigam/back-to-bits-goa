# Contributing

Thanks for helping. You do not need to ask before you start on something small; for anything big, open an issue first so two people do not build the same thing.

## Report something

[Open an issue](../../issues/new/choose). The game's pause menu has "Report a bug", which fills in where you were standing. Issues are public: please leave out phone numbers, roll numbers and other people's names.

## Change something

1. Fork the repository and make a branch from `main`.
2. `npm install`, `npm run dev`, make the change.
3. `npm run build` must pass.
4. Open a pull request. Say what changed, and add a screenshot if it can be seen.

Nobody pushes to `main` directly. A maintainer reviews each pull request and merges it.

## Good to know

- Read [docs/ENGINE.md](docs/ENGINE.md) first. New things go in a plugin of their own in `src/plugins/`.
- Buildings: edit the script in `blender/`, not the `.glb`. The command is at the top of each script and in ENGINE.md. Commit the script and the model together.
- Tests are in `tests/` and need Google Chrome and the dev server running, for example `node tests/physics_check.mjs`. Run the one for the area you changed.
- The game has to stay smooth on phones. Try your change with `?phone=1&q=low&debug`, and say in the pull request if draw calls went up.
- Buttons, prompts and menus are in English. What people say, and the messages at the top, are in Hinglish.

## What we cannot take

- The institute's crest or logo, or anything that looks like an official document.
- Real people: names of students or staff, faces, phone numbers.
- Photos, sounds, models or code you may not share. Say where each new asset comes from and add it to `credits/`.

By opening a pull request you agree that your contribution is under the [MIT licence](LICENSE).

Be kind. Maintainers may remove comments and block people who are not.
