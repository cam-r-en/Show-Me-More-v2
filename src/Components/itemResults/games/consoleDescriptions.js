const descriptions = {
  steam: "Steam is Valve's PC gaming platform, where players can discover, purchase, download, and play games. Its catalog includes games for Windows, macOS, and Linux.",
  playstation: "PlayStation is Sony's family of gaming systems, spanning multiple generations of home consoles and portable devices.",
  xbox: "Xbox is Microsoft's gaming platform, encompassing several generations of home consoles and a wider gaming ecosystem.",
  nintendo: "Nintendo's gaming systems include home consoles, handheld devices, and hybrid systems across several generations.",
  mobile: "Mobile games are played on devices such as phones and tablets, including those running iOS or Android.",
};

export function getConsoleDescription(name, platform) {
  const key = name.toLowerCase();
  const fallback = descriptions[key];
  if (!fallback) {
    console.warn("No description is available for console:", name);
    return null;
  }

  const providerDescription = platform.description || platform.summary;
  if (providerDescription && platform.name?.toLowerCase() === key) {
    return providerDescription;
  }
  if (providerDescription && ["playstation", "xbox", "nintendo"].includes(key) && platform.name) {
    return `${fallback} IGDB describes ${platform.name}: ${providerDescription}`;
  }
  return fallback;
}
