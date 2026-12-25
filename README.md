# Calorie App

<img src="./assets/icon.png" alt="App icon: a beetroot with a gold calorie ring" width="96">

A personal calorie tracker for Android. Take a photo of a meal or describe it, and Claude estimates the calories and macros. It also tracks weight and sleep, and has a coach that answers questions using your own log.

Built with Expo (React Native) and TypeScript. There is no backend: your log is stored on the phone, and the app calls the Claude API directly with your own key.

## Features

**Day**
- Estimate a meal from a photo, a description or both, including Indian home food
- Check the result before saving: change grams, remove items, or tell Claude what is wrong ("it was 3 rotis, and the curry is paneer"), with undo
- Calorie dial and protein, carbs and fat for the day
- Log sleep and wake times with a slider
- Open any of the last 21 days to add a meal you missed

**Progress**
- Weight progress towards your goal
- Calories and sleep for the last 7 days
- How much you eat after short and full nights, once there are 3 of each with meals logged
- Monthly calendar

**Coach**
- Log your weight and see the trend
- Ask your own questions, or tap a ready-made one such as "What should I eat next?"

**Profile**
- Body details, goal, activity, pace, food preferences and allergies
- Your Claude API key

## Getting started

You need:
- [Node.js](https://nodejs.org)
- An Android phone with Expo Go that supports SDK 58
- A Claude API key from the [Claude Console](https://platform.claude.com). API use is billed to your account.

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go. In the **Profile** tab, enter your details and API key, then tap **Save**.

Never put the API key in the code or commit it. The app asks for it and keeps it in the phone's secure storage.

## Build the Android app

This makes an APK that runs without a server. It needs a free [Expo](https://expo.dev) account.

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```

Open the link it prints on your phone and install the APK.

- **Updating:** build again and install over the existing app. Uninstalling first deletes your log and API key.
- **Expo Go and the installed app keep separate data.**
- **Building from your own Expo account:** remove `extra.eas.projectId` from `app.json` first, so EAS can create a new project.

## Project structure

| File | What it does |
|---|---|
| `App.tsx` | Tabs, loading and keyboard handling |
| `src/Dayscreen.tsx` | Day tab: add, check, correct and list meals |
| `src/CalenderScreen.tsx` | Progress tab: progress card and monthly calendar |
| `src/CoachScreen.tsx` | Coach tab: weight log and questions |
| `src/ProfileScreen.tsx` | Profile tab |
| `src/SleepCard.tsx` | Sleep slider |
| `src/ProgressCard.tsx` | Goal bar, 7-day chart and sleep comparison |
| `src/Dial.tsx`, `src/DayStrip.tsx` | Calorie dial and day picker |
| `src/claude.ts` | Claude API calls, prompts and the model name |
| `src/db.ts` | SQLite tables and queries |
| `src/nutrition.ts` | Calorie target, weight trend, sleep and date helpers |
| `src/ui.tsx` | Colours, styles and shared components |

Check types before committing:

```bash
npx tsc --noEmit
```

## How the calorie target works

1. Resting calories come from the Mifflin-St Jeor equation.
2. That is multiplied by your activity level to estimate maintenance.
3. If you are above your goal weight, a deficit is taken off for your chosen pace, counting 7,700 kcal per kg.
4. The target never goes below 1,500 kcal for men or 1,200 kcal for women.

Sleep does not change the target.

## Privacy

- Meals, weights, sleep, profile and coach history are stored in a SQLite database on the phone.
- Meal photos, notes and corrections are sent to the Claude API to make an estimate.
- Coach questions are sent with your profile, current weight and trend, and the last 14 days of meals and sleep.
- There is no backup or export yet, so losing the phone or uninstalling the app loses the log.

## Limitations

- Calorie estimates can be well off, especially for oil, ghee and portion size. Check them before saving.
- A saved meal cannot be edited, only deleted and added again.
- The formulas are for adults aged 18 and over.
- This is not medical advice. Speak to a doctor or dietitian first if you have a health condition, are pregnant, take regular medication or have had an eating disorder.
