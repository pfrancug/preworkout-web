import { tool } from 'ai';
import { z } from 'zod';

const BMR_CONSTANTS = {
  WEIGHT_MULTIPLIER: 10,
  HEIGHT_MULTIPLIER: 6.25,
  AGE_MULTIPLIER: 5,
  MALE_FACTOR: 5,
  FEMALE_FACTOR: -161,
} as const;

const CALORIE_DEFICITS = {
  MILD: 250,
  MODERATE: 500,
  EXTREME: 1000,
} as const;

export const calculateCaloriesTool = tool({
  description:
    'Calculate daily calorie intake using the Mifflin-St Jeor equation. ' +
    'Returns BMR, maintenance calories (TDEE), and recommended intake at mild (-250), moderate (-500), and extreme (-1000) deficit levels. ' +
    'Use this tool whenever the user asks about how many calories they should eat, their TDEE, BMR, or daily calorie needs.',
  inputSchema: z.object({
    gender: z
      .enum(['male', 'female'])
      .describe('Biological sex for BMR calculation'),
    age: z.number().describe('Age in years'),
    height: z.number().describe('Height in centimeters'),
    weight: z.number().describe('Weight in kilograms'),
    activity: z
      .number()
      .describe(
        'Activity multiplier: 1.0 = BMR only, 1.2 = sedentary (little or no exercise), ' +
          '1.375 = lightly active (1-3 days/week), 1.55 = moderately active (4-5 days/week), ' +
          '1.725 = active (6-7 days/week), 1.9 = very active (intense daily exercise or physical job)',
      ),
  }),
  execute: async ({ gender, age, height, weight, activity }) => {
    const W = BMR_CONSTANTS.WEIGHT_MULTIPLIER * weight;
    const H = BMR_CONSTANTS.HEIGHT_MULTIPLIER * height;
    const A = BMR_CONSTANTS.AGE_MULTIPLIER * age;
    const genderFactor =
      gender === 'male'
        ? BMR_CONSTANTS.MALE_FACTOR
        : BMR_CONSTANTS.FEMALE_FACTOR;

    const bmr = Math.round(W + H - A + genderFactor);
    const maintenance = Math.round(bmr * activity);

    return {
      bmr,
      maintenance,
      mildDeficit: {
        calories: maintenance - CALORIE_DEFICITS.MILD,
        deficit: CALORIE_DEFICITS.MILD,
      },
      moderateDeficit: {
        calories: maintenance - CALORIE_DEFICITS.MODERATE,
        deficit: CALORIE_DEFICITS.MODERATE,
      },
      extremeDeficit: {
        calories: maintenance - CALORIE_DEFICITS.EXTREME,
        deficit: CALORIE_DEFICITS.EXTREME,
      },
    };
  },
});
