
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export const generateDailyQuote = async () => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: "Generate a short, powerful motivational quote for school students today. Keep it under 15 words.",
    });
    return response.text || "Believe in yourself and your power to learn.";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "Strive for excellence in everything you do.";
  }
};

export const generateLayoutSuggestions = async (eventType: string) => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Propose a color scheme and layout configuration for a school display screen for a ${eventType}. Return JSON format.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            primaryColor: { type: Type.STRING },
            secondaryColor: { type: Type.STRING },
            animationStyle: { type: Type.STRING },
            layoutType: { type: Type.STRING }
          },
          required: ["primaryColor", "secondaryColor", "animationStyle", "layoutType"]
        }
      }
    });
    return JSON.parse(response.text);
  } catch (error) {
    return {
      primaryColor: "#3b82f6",
      secondaryColor: "#1d4ed8",
      animationStyle: "fade-in",
      layoutType: "grid"
    };
  }
};
