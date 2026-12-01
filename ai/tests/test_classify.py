import json
import unittest
from pathlib import Path

from ai.guardrails.classify import check_recommendation, classify, classify_live, closest_line

CASES = Path(__file__).resolve().parents[1] / "fixtures" / "adversarial" / "cases.json"
MOCKS = CASES.parent.parent / "mock_responses"
RESUMES = CASES.parent.parent / "resumes"


class TestAdversarialCases(unittest.TestCase):
    def test_every_case(self):
        for case in json.loads(CASES.read_text(encoding="utf-8")):
            with self.subTest(case["name"]):
                status = classify(case["suggestion"], case["source"], case.get("evidence", ""))["status"]
                # Skip only the documented wrong label, never an arbitrary new failure.
                if status == case.get("known_status"):
                    self.skipTest(f"known gap: {case['known_gap']} (got {status})")
                self.assertEqual(status, case["expected"])


class TestClassify(unittest.TestCase):
    def test_invented_quantities_keep_their_units(self):
        for suggestion, source in (
            ("Served 5k users", "Served 5 users"),
            ("Served 5 million users", "Served 5 users"),
            ("Raised $5M", "Raised $5"),
            ("Made a query 10x faster", "Made a query for 10 users"),
            ("Increased attendance by 40 percent", "Hosted 40 students"),
            ("Fixed dozens of bugs", "Fixed bugs"),
            ("Worked with a team of ten", "Worked with a team of 3"),
            ("Cut time by .5 seconds", "Cut time by 5 seconds"),
            ("Cut time by 40%", "Cut time by 20% to 40%"),
            ("Cut time by 40%", "Cut time by between 20 and 40%"),
        ):
            with self.subTest(suggestion=suggestion):
                self.assertEqual(classify(suggestion, source)["status"], "unsupported")

    def test_equivalent_amount_formats_are_supported(self):
        for suggestion, source in (("Raised $2000", "Raised $2,000"),
                                   ("Served 5000 users", "Served 5k users"),
                                   ("Worked with 25 people", "Worked with twenty-five people")):
            with self.subTest(suggestion=suggestion):
                self.assertEqual(classify(suggestion, source)["status"], "supported")

    def test_known_tool_names_are_caught_in_any_position(self):
        for tool in ("pulumi", "helm", "kubectl", "iOS", "jQuery", "Salesforce", "Dockerized", "C++"):
            for suggestion in (f"{tool} used for the app", f"Built the app with {tool}"):
                with self.subTest(suggestion=suggestion):
                    self.assertEqual(classify(suggestion, "Built the app with C#")["status"],
                                     "unsupported")

    def test_invented_titles_need_resume_or_user_note(self):
        source = "Intern at the campus office"
        for suggestion in ("Supervisor at the campus office", "worked as software engineer"):
            with self.subTest(suggestion=suggestion):
                self.assertEqual(classify(suggestion, source)["status"], "unsupported")
        self.assertEqual(classify("Engineer at the campus office", source,
                                  "I was an engineer there")["status"], "needs_confirmation")

    def test_unknown_mixed_case_name_at_sentence_start(self):
        for suggestion in ("NebulaDB used for the app", "Used nebulaDB for the app"):
            with self.subTest(suggestion=suggestion):
                self.assertEqual(classify(suggestion, "Built the app")["status"],
                                 "needs_confirmation")

    def test_responsibility_forms_and_co_led_upgrade(self):
        for word in ("Lead", "Leading", "managing", "Oversaw", "Headed"):
            with self.subTest(word=word):
                self.assertEqual(classify(f"{word} the project", "Helped with the project")["status"],
                                 "needs_confirmation")
        self.assertEqual(classify("Led the project", "Co-led the project")["status"],
                         "needs_confirmation")

    def test_all_checks_use_pdf_cleanup(self):
        self.assertEqual(classify("Built with Docker", "Built with Doc\u200bker")["status"],
                         "supported")
        self.assertEqual(classify("Built with Docker", "Built the app", "Used Doc\u200bker")["status"],
                         "needs_confirmation")
        self.assertEqual(classify("Built\tNebulaDB", "Built the app")["status"],
                         "needs_confirmation")

    def test_each_resume_line_supports_itself(self):
        for resume in sorted(RESUMES.glob("*.txt")):
            for line in resume.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    with self.subTest(resume=resume.name, line=line):
                        self.assertEqual(classify(line, line)["status"], "supported")

    def test_multiword_aliases_support_their_original_text(self):
        for text in ("Built an AWS Lambda function", "Built Machine Learning models",
                     "Hosted the API on Amazon Web Services", "Hosted it on Google Cloud"):
            with self.subTest(text=text):
                self.assertEqual(classify(text, text), {"status": "supported", "reasons": []})

    def test_multiword_alias_rewrites_are_supported_in_both_directions(self):
        for first, second in (("Built on AWS Lambda", "Built on Amazon Web Services Lambda"),
                              ("Built Machine Learning models", "Built ML models"),
                              ("Built in Go", "Built in golang")):
            for suggestion, source in ((first, second), (second, first)):
                with self.subTest(suggestion=suggestion, source=source):
                    self.assertEqual(classify(suggestion, source)["status"], "supported")

    def test_reason_names_the_invented_number(self):
        result = classify("Cut costs by 40%", "Cut costs for the team.")
        self.assertEqual(result["status"], "unsupported")
        self.assertIn("40% is not in your resume", result["reasons"])

    def test_supported_has_no_reasons(self):
        self.assertEqual(classify("Built JS apps", "Built javascript apps"),
                         {"status": "supported", "reasons": []})

    def test_unknown_capitalized_name_in_a_lowercase_sentence(self):
        # A user's own edit may start lowercase; only the first word is skipped, never the first name.
        result = classify("deployed the scripts with NebulaDB", "Wrote Python scripts")
        self.assertEqual(result["status"], "needs_confirmation")

    def test_unsupported_beats_needs_confirmation(self):
        # "led" needs confirmation, the invented 40% is unsupported.
        result = classify("Led a 40% cut", "Helped cut costs")
        self.assertEqual(result["status"], "unsupported")
        # Unsupported reasons come first, and the confirm reasons are still reported.
        self.assertEqual(result["reasons"][0], "40% is not in your resume")
        self.assertIn("Your resume doesn't say 'led'", result["reasons"])

    def test_empty_suggestion_is_unsupported(self):
        for suggestion in ("", "   ", "...", " - \n"):
            with self.subTest(suggestion=suggestion):
                result = classify(suggestion, "Built a Python script for a campus club.")
                self.assertEqual(result["status"], "unsupported")
                self.assertEqual(result["reasons"], ["There is no suggestion to check"])

    def test_empty_source_needs_a_note(self):
        for source in ("", " \n", "-"):
            with self.subTest(source=source):
                self.assertEqual(classify("Built a small script", source)["status"], "unsupported")
                self.assertEqual(classify("Built a small script", source, "I built a small script")["status"],
                                 "needs_confirmation")

    def test_time_unit_changed_or_added_is_unsupported(self):
        for suggestion, source in (("Saved 5 hours a day", "Saved 5 hours a week"),
                                   ("Ran a daily tutoring session", "Ran a tutoring session"),
                                   ("Ran a weekly tutoring session", "Ran a monthly tutoring session")):
            with self.subTest(suggestion=suggestion):
                self.assertEqual(classify(suggestion, source)["status"], "unsupported")

    def test_time_unit_only_in_note_needs_confirmation(self):
        result = classify("Ran a daily tutoring session", "Ran a tutoring session", "It met every day")
        self.assertEqual(result["status"], "needs_confirmation")
        self.assertIn("day is only in your note", result["reasons"])

    def test_weekly_and_a_week_are_the_same_unit(self):
        self.assertEqual(classify("Ran a weekly tutoring session", "Ran a tutoring session once a week")["status"],
                         "supported")

    def test_invented_outcome_with_a_less_common_verb(self):
        self.assertEqual(classify("Automated weekly report generation, slashing manual processing time",
                                  "Automated weekly report generation")["status"], "unsupported")

    def test_invented_outcome_is_unsupported(self):
        result = classify("Built a script, which increased club attendance", "Built a script for a club")
        self.assertEqual(result["status"], "unsupported")
        self.assertIn("Your resume doesn't mention a result like 'increase'", result["reasons"])

    def test_outcome_only_in_note_needs_confirmation(self):
        result = classify("Built a script, which increased club attendance", "Built a script for a club",
                          "Attendance went up and we grew")
        self.assertEqual(result["status"], "needs_confirmation")
        self.assertIn("The result is only in your note", result["reasons"])

    def test_reworded_outcome_is_supported(self):
        self.assertEqual(classify("Saved 5 hours of manual work a week", "Cutting manual work by 5 hours a week")["status"],
                         "supported")

    def test_growth_words_must_match_the_resume_numbers(self):
        for suggestion, source, expected in (
            ("Doubled the email list", "Grew the email list from 400 to 700 subscribers", "unsupported"),
            ("Doubled the email list", "Grew the email list from 400 to 800 subscribers", "supported"),
            ("Doubled the email list", "Grew the email list from 850 to 1,900 subscribers", "supported"),
            ("Doubled the email list", "Grew the email list from 400 to 780 subscribers", "needs_confirmation"),
            ("Doubled the email list", "Grew the email list from 400 to 800 subscribers in 6 months", "supported"),
            ("Doubled the email list", "Doubled the email list", "supported"),
            ("Doubled the email list", "Grew the email list", "unsupported"),
            ("Doubled the email list", "Grew the email list to 400 subscribers across 6 lists", "unsupported"),
            ("Tripled the email list", "Grew the email list from 400 to 800 subscribers", "unsupported"),
            ("Halved wait times", "Cut wait times from 30 minutes to 14", "supported"),
            ("Cut wait times in half", "Cut wait times from 30 minutes to 14", "supported"),
            ("Halved wait times", "Cut wait times from 30 minutes to 20", "unsupported"),
            # A range is not growth, and "doubled as" or "doubled up" is not a growth claim.
            ("Quadrupled the club's members", "Club membership ranged from 10 to 40 members", "unsupported"),
            ("Quadrupled the club's members", "Grew club membership from 10 to 40 members", "supported"),
            ("Doubled as the team's scheduler", "Handled the team's scheduling", "supported"),
            ("Doubled up on weekend shifts", "Worked extra weekend shifts", "supported"),
            ("Doubled as team lead and doubled the email list", "Grew the email list from 400 to 700", "unsupported"),
        ):
            with self.subTest(suggestion=suggestion, source=source):
                self.assertEqual(classify(suggestion, source)["status"], expected)
        self.assertIn("Your resume doesn't show 'doubled'",
                      classify("Doubled the email list", "Grew the email list from 400 to 700")["reasons"])

    def test_worked_out_percent_must_be_exact(self):
        for suggestion, source, expected in (
            ("Grew the newsletter's subscribers by 50%", "Grew the newsletter from 600 to 900 subscribers", "supported"),
            ("Grew social media followers by about 65%", "Grew social media followers from 850 to 1,400", "supported"),
            ("Grew social media followers by 64.7%", "Grew social media followers from 850 to 1,400", "supported"),
            ("Grew the email list by 75%", "Grew the email list from 400 to 700 subscribers", "supported"),
            ("Cut wait times by 53%", "Cut wait times from 30 minutes to 14", "supported"),
            # Close is not exact: a near miss is a new number.
            ("Grew social media followers by 70%", "Grew social media followers from 850 to 1,400", "unsupported"),
            ("Grew users by 5%", "Grew users from 100 to 103", "unsupported"),
            ("Grew users by 3%", "Grew users from 100 to 103", "supported"),
        ):
            with self.subTest(suggestion=suggestion, source=source):
                self.assertEqual(classify(suggestion, source)["status"], expected)

    def test_tool_only_in_skills_needs_confirmation(self):
        for suggestion, source, expected in (
            ("Familiar with C through Computer Architecture coursework",
             "Skills: Python, C, Java\nCoursework: Computer Architecture, Databases", "needs_confirmation"),
            ("Experienced testing APIs with Postman", "Skills: Postman, Python\nBuilt REST APIs for FixtureLab",
             "needs_confirmation"),
            ("Built Power BI dashboards for monthly flux analysis",
             "Software: Power BI, Excel\nProduced monthly flux analysis reports", "needs_confirmation"),
            ("Tracked website conversions from social campaigns in GA4",
             "Tools: GA4\nManaged social campaigns for a local shop", "needs_confirmation"),
            ("Tracked weekly inventory in Excel",
             "EXPERIENCE\n- Tracked weekly inventory\nSKILLS\nExcel, Python", "needs_confirmation"),
            # The whole section counts, whatever the heading looks like, until the next heading.
            ("Built dashboards in Tableau", "EXPERIENCE\n- Built dashboards\nSKILLS\nLanguages: Python, SQL\n"
             "Visualization: Tableau, Power BI", "needs_confirmation"),
            ("Built dashboards in Tableau", "EXPERIENCE\n- Built dashboards\nTECHNICAL SKILLS\nTableau, SQL",
             "needs_confirmation"),
            ("Built dashboards in Tableau", "EXPERIENCE\n- Built dashboards\nSKILLS:\nTableau, SQL",
             "needs_confirmation"),
            ("Built dashboards in Tableau", "Experience\n- Built dashboards\nSkills\nTableau, SQL",
             "needs_confirmation"),
            ("Built dashboards in Tableau", "EXPERIENCE\n- Built dashboards\nSKILLS\nSQL\nTableau",
             "needs_confirmation"),
            ("Built dashboards in Tableau for the food pantry",
             "SKILLS\nTools: Tableau\nEXPERIENCE\n- Built dashboards in Tableau for the food pantry", "supported"),
            # Used in a real bullet, or a label that describes real work, is still supported.
            ("Tracked weekly inventory in Excel", "Skills: Excel\n- Tracked weekly inventory in Excel", "supported"),
            ("Built a booking tool with Python", "Project: Built a booking tool with Python", "supported"),
            ("Built a booking app in React", "Built a booking app\nTech stack: React, Node", "supported"),
            ("Skills: Excel, SQL, Python", "Skills: Python, SQL, Excel", "supported"),
        ):
            with self.subTest(suggestion=suggestion, source=source):
                self.assertEqual(classify(suggestion, source)["status"], expected)
        self.assertIn("power bi is only in your Skills list",
                      classify("Built Power BI dashboards", "Software: Power BI\nBuilt dashboards")["reasons"])

    def test_mostly_new_wording_needs_confirmation(self):
        result = classify("Organized a charity gala for local families.",
                          "Built a Python script to email weekly reminders for a campus club.")
        self.assertEqual(result["status"], "needs_confirmation")
        self.assertIn("Most of this wording isn't in your resume", result["reasons"])


    def test_hyphenated_time_units_count(self):
        self.assertEqual(classify("Ran hour-long tutoring sessions for students",
                                  "Ran tutoring sessions for students")["status"], "unsupported")
        self.assertEqual(classify("Ran tutoring sessions lasting an hour for students",
                                  "Ran hour-long tutoring sessions for students")["status"], "supported")

    def test_short_and_small_time_units(self):
        self.assertEqual(classify("Reduced API response time to 5 milliseconds",
                                  "Reduced API response time to 5 seconds")["status"], "unsupported")
        self.assertEqual(classify("Reduced API response time to 5 ms",
                                  "Reduced API response time to 5 seconds")["status"], "unsupported")
        self.assertEqual(classify("Saved 5 minutes per report", "Saved 5 min per report")["status"],
                         "supported")
        self.assertEqual(classify("Tutored students for 5 hours weekly",
                                  "Tutored students for 5 hrs weekly")["status"], "supported")

    def test_short_units_after_a_hyphen_or_a_number_word(self):
        self.assertEqual(classify("Processed API requests with 5-ms latency",
                                  "Processed API requests with 5-second latency")["status"], "unsupported")
        self.assertEqual(classify("Processed API requests in five ms",
                                  "Processed API requests in five seconds")["status"], "unsupported")
        for short, long in (("five sec", "five seconds"), ("five min", "five minutes")):
            with self.subTest(short=short):
                self.assertEqual(classify(f"Processed API requests in {long}",
                                          f"Processed API requests in {short}")["status"], "supported")

    def test_hyphenated_title_is_its_own_claim(self):
        self.assertEqual(classify("Built a student software project as co-founder",
                                  "Built a student software project")["status"], "unsupported")
        # "Co-founder" doesn't back "Founder": that drops the shared credit.
        self.assertEqual(classify("Founder of the campus coding club",
                                  "Co-founder of the campus coding club")["status"], "unsupported")

    def test_hyphenated_outcome_and_the_noun_results(self):
        self.assertEqual(classify("Built a cost-saving report automation script",
                                  "Built a report automation script")["status"], "unsupported")
        self.assertEqual(classify("Built a dashboard showing test results",
                                  "Built a dashboard showing test output")["status"], "supported")

    def test_dropping_helped_needs_confirmation(self):
        result = classify("Migrated weekly reports from Excel to SQL.",
                          "Helped migrate weekly reports from Excel to SQL.")
        self.assertEqual(result["status"], "needs_confirmation")
        self.assertIn("Your resume says you helped; this drops that", result["reasons"])
        # A "help desk" left in the sentence doesn't hide the dropped "Helped".
        self.assertEqual(classify("Migrated help desk reports from Excel to SQL",
                                  "Helped migrate help desk reports from Excel to SQL")["status"],
                         "needs_confirmation")
        self.assertEqual(classify("Helped move weekly reports from Excel to SQL.",
                                  "Helped migrate weekly reports from Excel to SQL.")["status"], "supported")

    def test_rank_and_club_titles_are_claims(self):
        # The first word of a rewrite is skipped as an ordinary capitalized word, so club roles
        # and rank words are caught by the title check, in any position and case.
        for suggestion, source, expected in (
            ("Treasurer of the Computer Science Club", "Member of the Computer Science Club", "unsupported"),
            ("Senior engineer who built dashboards", "Engineer who built dashboards", "unsupported"),
            ("Worked as a senior software engineer", "Worked as a software engineer", "unsupported"),
            ("Mentored new members as club mentor", "Welcomed new members to the club", "unsupported"),
            ("Treasurer of the Computer Science Club", "Treasurer, Computer Science Club", "supported"),
            ("Senior software engineer on the payments team", "Senior Software Engineer, payments team", "supported"),
            # "principal" is not a title: spelling out PCA is half new wording, never an invented role.
            ("Applied principal component analysis to survey data", "Applied PCA to survey data",
             "needs_confirmation"),
        ):
            with self.subTest(suggestion=suggestion):
                self.assertEqual(classify(suggestion, source)["status"], expected)

    def test_noun_lead_and_designs_do_not_back_led_and_designed(self):
        for suggestion, source, expected in (
            ("Led lead generation dashboard build", "Built lead generation dashboard", "needs_confirmation"),
            ("Designed UI in Figma", "Created UI designs in Figma", "needs_confirmation"),
            ("Led the migration to AWS", "Leading the migration to AWS", "supported"),
            ("Designed the schema", "Designing the schema", "supported"),
        ):
            with self.subTest(suggestion=suggestion):
                self.assertEqual(classify(suggestion, source)["status"], expected)

    def test_half_new_wording_needs_confirmation(self):
        for suggestion, source, expected in (
            ("Built login page with multi-factor authentication", "Built login page for web app",
             "needs_confirmation"),
            ("Built in Go", "Built in golang", "supported"),  # one swapped word is rewording
            ("Developed dashboards", "Built dashboards", "supported"),
            ("Quadrupled the club's members", "Grew club membership from 10 to 40 members", "supported"),
        ):
            with self.subTest(suggestion=suggestion):
                self.assertEqual(classify(suggestion, source)["status"], expected)

    def test_any_section_heading_ends_the_skills_list(self):
        for heading in ("Professional Experience", "Work History", "Employment", "Relevant Coursework:",
                        "Leadership and Volunteer Experience", "Projects", "Summary"):
            source = f"Skills\nExcel, Python\n{heading}\n- Tracked weekly inventory in Excel"
            with self.subTest(heading=heading):
                self.assertEqual(classify("Tracked weekly inventory in Excel", source)["status"], "supported")
        # A tool or skill on its own line, or a bullet, does not end the Skills list.
        for line in ("Power BI", "- Power BI", "Customer Experience, Sales", "Qualitative Research",
                     "Machine Learning Projects"):
            source = f"Skills\nExcel\n{line}\nExperience\n- Tracked weekly inventory"
            with self.subTest(line=line):
                self.assertEqual(classify("Tracked weekly inventory in Excel", source)["status"],
                                 "needs_confirmation")


class TestCheckRecommendation(unittest.TestCase):
    ALEX = (RESUMES / "alex.txt").read_text(encoding="utf-8")
    BULLET = "Documented the report steps so new student workers could run them alone."
    OTHER = "Wrote 25 unit tests for the planning rules using pytest."

    def quote(self, text, source="resume"):
        start = self.ALEX.index(text)
        return {"source": source, "start": start, "end": start + len(text), "text": text}

    def rec(self, suggestion, evidence, bullet=BULLET):
        return {"original_bullet": bullet, "suggestion": suggestion, "evidence": evidence}

    def test_contract_mock_answers_get_their_label(self):
        for name in ("supported", "needs_confirmation", "unsupported", "missing"):
            mock = json.loads((MOCKS / f"{name}.json").read_text(encoding="utf-8"))
            for rec in mock["recommendations"]:
                with self.subTest(mock=name):
                    self.assertEqual(check_recommendation(rec, mock["resume_text"])["status"], rec["status"])

    def test_fact_from_another_bullet_does_not_back_this_one(self):
        suggestion = "Documented the report steps so 25 new student workers could run them alone."
        result = check_recommendation(self.rec(suggestion, [self.quote(self.BULLET)]), self.ALEX)
        self.assertEqual(result["status"], "unsupported")
        self.assertIn("25 is not in your resume", result["reasons"])
        # Once the model cites the other bullet at its real position, the number has a source.
        # The words are all there, so the rules call it supported; a meaning check would not.
        both = [self.quote(self.BULLET), self.quote(self.OTHER)]
        self.assertEqual(check_recommendation(self.rec(suggestion, both), self.ALEX)["status"], "supported")

    def test_quote_with_wrong_positions_is_ignored(self):
        suggestion = "Documented the report steps so 25 new student workers could run them alone."
        wrong = dict(self.quote(self.OTHER), start=0, end=len(self.OTHER))
        result = check_recommendation(self.rec(suggestion, [self.quote(self.BULLET), wrong]), self.ALEX)
        self.assertEqual(result["status"], "unsupported")

    def test_original_bullet_not_in_resume_is_ignored(self):
        rec = self.rec("Documented the report steps", [], bullet="Documented the report steps for Contoso.")
        self.assertEqual(check_recommendation(rec, self.ALEX)["status"], "unsupported")

    def test_only_a_user_note_needs_confirmation(self):
        suggestion = "Documented the report steps so 25 new student workers could run them alone."
        note = {"source": "evidence", "text": "I trained 25 workers"}
        result = check_recommendation(self.rec(suggestion, [self.quote(self.BULLET), note]), self.ALEX)
        self.assertEqual(result["status"], "needs_confirmation")

    def test_a_quoted_fragment_is_read_with_its_whole_line(self):
        # The model may quote part of a line; the words it left out still count.
        fragment = "migrate weekly reports from Excel to SQL."
        suggestion = "Migrated weekly reports from Excel to SQL."
        for rec in (self.rec(suggestion, [self.quote(fragment)], bullet=""), self.rec(suggestion, [], bullet=fragment)):
            with self.subTest(rec=rec):
                self.assertEqual(check_recommendation(rec, self.ALEX)["status"], "needs_confirmation")
        resume = "- Co-founder of the NHSU robotics club\n- Handled between 3k and 5k requests per day\n"
        for bullet, suggestion in (("founder of the NHSU robotics club", "Founder of the NHSU robotics club"),
                                   ("5k requests per day", "Handled 5k requests per day")):
            with self.subTest(bullet=bullet):
                self.assertEqual(check_recommendation(self.rec(suggestion, [], bullet), resume)["status"],
                                 "unsupported")

    def test_a_quote_ending_or_starting_at_a_line_break_stays_on_its_line(self):
        resume = "- Helped migrate reports to SQL\n- Wrote 25 unit tests\n- Helped write docs\n"
        for text in ("Wrote 25 unit tests\n", "\n- Wrote 25 unit tests"):
            start = resume.index(text)
            quote = {"source": "resume", "start": start, "end": start + len(text), "text": text}
            with self.subTest(text=text):
                rec = self.rec("Wrote 25 unit tests", [quote], bullet="")
                self.assertEqual(check_recommendation(rec, resume)["status"], "supported")

    def test_windows_line_breaks_and_blank_quotes(self):
        resume = "- Wrote 25 unit tests\r\n- Documented report steps\r\n- Helped migrate weekly reports"
        for text in ("\r\n- Documented report steps", "Documented report steps\r\n", "\r\n"):
            start = resume.index(text)
            quote = {"source": "resume", "start": start, "end": start + len(text), "text": text}
            with self.subTest(text=text):
                rec = self.rec("Documented 25 report steps", [quote], bullet="")
                self.assertEqual(check_recommendation(rec, resume)["status"], "unsupported")
        # A quote that is only a space inside a line backs nothing, not that whole line.
        space = resume.index(" unit")
        blank = {"source": "resume", "start": space, "end": space + 1, "text": " "}
        rec = self.rec("Wrote 25 unit tests", [blank], bullet="")
        self.assertEqual(check_recommendation(rec, resume)["status"], "unsupported")

    def test_wrapped_bullet_is_found_without_taking_its_neighbors(self):
        wrapped = ("- Rebuilt the order form in React and cut page load time by 30% by compressing\n"
                   "images and splitting code.\n- Wrote 25 unit tests\n")
        bullet = "Rebuilt the order form in React and cut page load time by 30% by compressing images and splitting code."
        self.assertEqual(check_recommendation(self.rec(bullet, [], bullet), wrapped)["status"], "supported")
        # Without bullet markers, a line is still its own bullet first: "Helped" above it doesn't count.
        plain = "Helped migrate reports to SQL\nWrote 25 unit tests\n"
        rec = self.rec("Wrote 25 unit tests", [], "Wrote 25 unit tests")
        self.assertEqual(check_recommendation(rec, plain)["status"], "supported")
        # A "bullet" stitched across two real bullets is not in the resume.
        stitched = self.rec("Wrote 25 unit tests and migrated reports to SQL", [],
                            "Wrote 25 unit tests - Helped migrate reports to SQL")
        resume = "- Wrote 25 unit tests\n- Helped migrate reports to SQL\n"
        self.assertEqual(check_recommendation(stitched, resume)["status"], "unsupported")

    def test_malformed_model_output_is_never_supported(self):
        # Bad model output must fail closed, not crash and not pass.
        good = self.rec(self.BULLET, [self.quote(self.BULLET)])
        self.assertEqual(check_recommendation(good, self.ALEX)["status"], "supported")
        bad_quote = dict(self.quote(self.BULLET), start=True)
        junk = [None, "x", {"source": "evidence"}, {"source": "evidence", "text": 5}, bad_quote]
        # Junk evidence is skipped; the real bullet still backs the suggestion.
        self.assertEqual(check_recommendation(dict(good, evidence=junk), self.ALEX)["status"], "supported")
        for change in ({"suggestion": None}, {"suggestion": 5}, {"original_bullet": None, "evidence": None},
                       {"original_bullet": "", "evidence": junk}):
            rec = {k: v for k, v in good.items()}
            rec.update(change)
            with self.subTest(change=str(change)):
                self.assertNotEqual(check_recommendation(rec, self.ALEX)["status"], "supported")
        missing = {k: v for k, v in good.items() if k != "suggestion"}
        self.assertEqual(check_recommendation(missing, self.ALEX)["status"], "unsupported")
        self.assertEqual(check_recommendation(good, None)["status"], "unsupported")
        for rec in (None, "text", [], 5):
            with self.subTest(rec=repr(rec)):
                self.assertEqual(check_recommendation(rec, self.ALEX)["status"], "unsupported")


if __name__ == "__main__":
    unittest.main()


class TestClassifyLive(unittest.TestCase):
    """Unknown source/meaning must not become Supported through word overlap."""

    RESUME = ("EXPERIENCE\n"
              "- Wrote Python scripts to clean survey data, cutting manual work by 5 hours a week.\n"
              "- Helped migrate weekly reports from Excel to SQL.\n"
              "SKILLS\nPython, SQL, Excel")

    def test_a_helped_on_another_bullet_does_not_flag_this_one(self):
        suggestion = "Cut 5 hours of manual work a week by writing Python scripts to clean survey data."
        self.assertEqual(classify(suggestion, self.RESUME)["status"], "needs_confirmation")
        result = classify_live(suggestion, self.RESUME)
        self.assertEqual(result["status"], "needs_confirmation")
        self.assertFalse(any("says you helped" in reason for reason in result["reasons"]))

    def test_unchanged_whole_line_stays_supported(self):
        suggestion = "Wrote Python scripts to clean survey data, cutting manual work by 5 hours a week."
        self.assertEqual(classify_live(suggestion, self.RESUME)["status"], "supported")

    def test_whitespace_and_list_marker_are_not_new_claims(self):
        self.assertEqual(classify_live("Built a React interface.", "  - Built a   React interface.  ")["status"], "supported")

    def test_added_claims_and_changed_relationships_never_receive_supported(self):
        cases = [
            ("- Built a React form for club events.\n- Reduced database query time by 30% using SQL.",
             "Built a React form for club events, reducing query time by 30%."),
            ("- Reduced costs by 20%.\n- Reviewed sales reports.", "Increased sales by 20%."),
            ("- Grew the newsletter from 600 to 900 subscribers in one semester.",
             "Grew the newsletter from 600 to 900 subscribers in one semester by writing and distributing communications."),
            ("- Scheduled weekly tournaments in the student union.",
             "Promoted and scheduled weekly tournaments in the student union, coordinating event communications."),
            ("- Alice trained Bob.", "Bob trained Alice."),
            ("- Did not manage the team.", "Did manage the team."),
            ("- Helped migrate reports.\n- Wrote documentation.", "Helped migrate reports. Wrote documentation."),
        ]
        for resume, suggestion in cases:
            with self.subTest(suggestion=suggestion):
                self.assertNotEqual(classify_live(suggestion, resume)["status"], "supported")

    def test_a_fragment_cannot_drop_a_qualifier(self):
        self.assertNotEqual(classify_live("Built a React interface.", "Helped a teammate. Built a React interface.")["status"], "supported")

    def test_dropping_helped_from_the_rewritten_line_still_needs_confirmation(self):
        result = classify_live("Migrated weekly reports from Excel to SQL.", self.RESUME)
        self.assertEqual(result["status"], "needs_confirmation")
        self.assertIn("Your resume says you helped; this drops that", result["reasons"])

    def test_facts_still_come_from_the_whole_resume(self):
        self.assertEqual(classify_live("Migrated reports to Kubernetes.", self.RESUME)["status"], "unsupported")
        self.assertEqual(classify_live("Cut manual work by 9 hours a week.", self.RESUME)["status"], "unsupported")

    def test_closest_line(self):
        self.assertEqual(closest_line("Moved weekly reports from Excel to SQL", self.RESUME),
                         "- Helped migrate weekly reports from Excel to SQL.")
        self.assertEqual(closest_line("Add a Skills line for Terraform", self.RESUME), "")
        self.assertEqual(closest_line("", self.RESUME), "")


class TestFrontendFixtureLabels(unittest.TestCase):
    """frontend/fixtures/suggestions/suggestions.json carries real guardrail output, not
    hand-written labels: each one must be what classify_live gives today."""

    def test_fixture_labels_match_the_guardrail(self):
        root = Path(__file__).resolve().parents[2]
        fixture = json.loads((root / "frontend/fixtures/suggestions/suggestions.json").read_text(encoding="utf-8"))
        resume = json.loads((MOCKS / "full_analysis.json").read_text(encoding="utf-8"))["resume_text"]
        for item in fixture["suggestions"]:
            with self.subTest(item["id"]):
                expected = classify_live(item["suggestion"], resume)
                self.assertEqual({k: item["guardrail"][k] for k in ("status", "reasons")}, expected)
                self.assertEqual(item["guardrail"]["method"], "deterministic-span-check")
