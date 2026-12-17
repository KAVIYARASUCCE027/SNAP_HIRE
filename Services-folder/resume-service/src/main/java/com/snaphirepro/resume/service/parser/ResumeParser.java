package com.snaphirepro.resume.service.parser;

import com.snaphirepro.resume.exception.ResumeParsingException;
import lombok.extern.slf4j.Slf4j;
import org.apache.tika.Tika;
import org.apache.tika.exception.TikaException;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;

@Service
@Slf4j
public class ResumeParser {

    private final Tika tika;

    public ResumeParser() {
        this.tika = new Tika();
    }

    /**
     * Extracts text from a resume's bytes, sourced from the storage provider rather than a live
     * upload request — {@link com.snaphirepro.resume.service.ResumeService} always re-reads via
     * {@code storageProvider.download(...)} for parsing (whether the file just arrived via
     * multipart or was confirmed after a direct-to-S3 upload), so this one path serves both
     * storage backends and never depends on a multipart temp file surviving into the async worker.
     */
    public String extractText(InputStream inputStream, String filename) {
        try {
            log.info("Extracting text from file: {}", filename);
            return cleanup(tika.parseToString(inputStream));
        } catch (IOException | TikaException e) {
            log.error("Failed to parse resume: {}", filename, e);
            throw new ResumeParsingException("Failed to extract text from resume", e);
        }
    }

    /**
     * Normalizes whitespace WITHOUT discarding line breaks. Line structure matters to {@link
     * StructuredResumeExtractor}'s section detection (a section header like "EXPERIENCE" is only
     * recognized on its own line) and full-name heuristic (first substantial line) — collapsing
     * every newline to a space, as this method used to, would silently break that.
     */
    private String cleanup(String text) {
        if (text == null) return null;
        text = text.replace("\r\n", "\n").replace("\r", "\n");
        text = text.replaceAll("[ \t]+", " ");   // collapse horizontal whitespace only
        text = text.replaceAll("\n{3,}", "\n\n"); // collapse long runs of blank lines
        return text.trim();
    }
}
