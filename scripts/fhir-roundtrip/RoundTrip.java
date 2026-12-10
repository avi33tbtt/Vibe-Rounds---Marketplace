// S7.06e: reads FHIR R4 JSON files with the HL7 validator's bundled R4 model and writes each back out (<outdir>/<name>).
// Anything the R4 model does not know (an element that is not in R4, or the wrong place) is dropped on the way, so a difference between
// the input and the output is a structural error. Run by scripts/check-fhir-structure.js:  java -cp validator_cli.jar RoundTrip.java <outdir> <file>...
// PROTOTYPE. Synthetic data only. Not for clinical use.
import java.io.*;
import java.nio.file.*;
import org.hl7.fhir.r4.formats.IParser;
import org.hl7.fhir.r4.formats.JsonParser;
import org.hl7.fhir.r4.model.Resource;
public class RoundTrip {
  public static void main(String[] a) throws Exception {
    Path out = Paths.get(a[0]); Files.createDirectories(out);
    int bad = 0;
    for (int i = 1; i < a.length; i++) {
      try (InputStream in = new FileInputStream(a[i])) {
        JsonParser p = new JsonParser();
        Resource r = (Resource) p.parse(in);
        JsonParser w = new JsonParser(); w.setOutputStyle(IParser.OutputStyle.PRETTY);
        try (OutputStream o = new FileOutputStream(out.resolve(Paths.get(a[i]).getFileName()).toFile())) { w.compose(o, r); }
      } catch (Exception e) { bad++; System.out.println("PARSE-FAIL " + a[i] + ": " + e.getMessage()); }
    }
    System.exit(bad == 0 ? 0 : 1);
  }
}
