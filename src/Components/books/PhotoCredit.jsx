import "./PhotoCredit.css";

export default function PhotoCredit({ credit }) {
  if (!credit) return null;
  return (
    <small className="book-photo-credit">
      Photo: <a href={credit.descriptionUrl} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>{credit.artist}</a>
      {" / "}<a href={credit.licenseUrl} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>{credit.license}</a>
    </small>
  );
}

